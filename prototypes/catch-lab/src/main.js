// Catch Lab v2: co-op cat fishing on a plush pier, one to three phones.
// Roles: Eyes (look and track), Paw 1 and Paw 2 (cast, strike, rhythm).
import * as THREE from "three";
import * as Sound from "./audio.js";
import { broadcast, close, hostNow, joinRoom, makeCode, net, openRoom, sendTo, toHost } from "./net.js";
import { aimPoint, cameraPos, yawOf } from "./pose.js";
import { Sim } from "./sim.js";
import {
  CAT_POS, FUR, SPECIES, V3, WATER_Y, animateCat, animateGull, bobber, camera, clamp, fishRing, line, makeCat, makeFish,
  gull, renderer, resize as resizeWorld, reticle, ripple, scene, updateLine, updateWorld,
} from "./world.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem("catchlab2." + k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("catchlab2." + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};

// ---------------------------------------------------------------- app state
const ROLES = ["look", "hand0", "hand1"];
const ROLE_NAME = { look: "👀", hand0: "🐾1", hand1: "🐾2" };
const app = {
  screen: "start",
  fur: store.get("fur", 0),
  win: store.get("win", 150),
  code: null,
  players: [], // host: [{id, fur}]
  roles: { look: null, hand0: null, hand1: null },
  inGame: false,
  mine: new Set(),
  snap: null,
  notes: [],
  sim: null,
  cat: null,
  catFur: 0,
};
const isHost = () => net.mode !== "guest";
const me = () => net.selfId;

// ---------------------------------------------------------------- zoom & gesture guards
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener(
  "touchend",
  (e) => {
    const t = Date.now();
    if (t - lastTouchEnd < 350 && !e.target.closest("input")) e.preventDefault();
    lastTouchEnd = t;
  },
  { passive: false },
);
document.addEventListener(
  "touchmove",
  (e) => {
    if (e.touches.length > 1 || !e.target.closest(".scroll")) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener("contextmenu", (e) => e.preventDefault());

// ---------------------------------------------------------------- screens
function show(screen) {
  app.screen = screen;
  for (const s of ["start", "lobby"]) $("#" + s).classList.toggle("hidden", s !== screen);
  document.body.classList.toggle("ingame", screen === "game");
  layout();
}
function err(text) {
  $("#startErr").textContent = text;
}

// fur picker
function renderFurs() {
  $("#furs").innerHTML = FUR.map(
    (f, i) => `<button class="fur ${i === app.fur ? "on" : ""}" data-fur="${i}" style="--c:#${f.c.toString(16).padStart(6, "0")}" aria-label="${f.name}"></button>`,
  ).join("");
  for (const b of $$(".fur")) {
    b.onclick = () => {
      app.fur = Number(b.dataset.fur);
      store.set("fur", app.fur);
      renderFurs();
      setMenuCat();
      if (app.screen === "lobby") toHost({ t: "fur", fur: app.fur });
    };
  }
}

// ---------------------------------------------------------------- lobby (host side)
function hostHandle(from, m) {
  switch (m.t) {
    case "hello":
      if (!app.players.find((p) => p.id === from)) app.players.push({ id: from, fur: m.fur });
      broadcastLobby();
      if (app.inGame) sendTo(from, { t: "busy" });
      break;
    case "fur": {
      const p = app.players.find((x) => x.id === from);
      if (p) p.fur = m.fur;
      broadcastLobby();
      break;
    }
    case "claim":
      if (app.inGame || !ROLES.includes(m.role)) return;
      app.roles[m.role] = app.roles[m.role] === from ? null : from;
      broadcastLobby();
      break;
    case "look":
      if (app.sim && app.roles.look === from) app.sim.setLook(m.q, m.assist);
      break;
    case "swipe":
      if (app.sim && ownsLane(from, m.lane)) app.sim.swipe(m.lane, m.dir, m.speed, m.at);
      break;
    case "tap":
      if (app.sim && ownsLane(from, m.lane)) app.sim.tap(m.lane, m.at);
      break;
    case "judge":
      app.sim?.judge(m.id, m.kind);
      break;
    default:
  }
}
function ownsLane(id, lane) {
  return app.roles["hand" + lane] === id;
}
function lobbyMsg() {
  return { t: "lobby", players: app.players, roles: app.roles, code: app.code, win: app.win };
}
function broadcastLobby() {
  const m = lobbyMsg();
  broadcast(m);
  applyLobby(m);
}
function peerJoined() {
  /* wait for hello */
}
function peerLeft(id) {
  app.players = app.players.filter((p) => p.id !== id);
  for (const r of ROLES) if (app.roles[r] === id) app.roles[r] = app.inGame ? "host" : null;
  if (app.inGame) {
    const m = { t: "roles", roles: app.roles };
    broadcast(m);
    applyRoles(app.roles);
    app.sim?.msg("A friend left. This phone covers their role now.");
  }
  broadcastLobby();
}

// ---------------------------------------------------------------- lobby (all phones)
function applyLobby(m) {
  app.players = m.players;
  app.roles = m.roles;
  app.code = m.code;
  app.win = m.win;
  $("#roomCode").textContent = m.code || "SOLO";
  $("#winVal").textContent = m.win;
  $("#win").value = m.win;
  $("#players").innerHTML = m.players
    .map((p, i) => {
      const c = FUR[p.fur] || FUR[0];
      const label = p.id === me() ? "You" : i === 0 ? "Host" : `Cat ${i + 1}`;
      return `<span class="chip"><i style="--c:#${c.c.toString(16).padStart(6, "0")}"></i>${label}</span>`;
    })
    .join("");
  for (const b of $$(".role")) {
    const owner = m.roles[b.dataset.role];
    const idx = m.players.findIndex((p) => p.id === owner);
    b.classList.toggle("mine", owner === me());
    b.classList.toggle("taken", !!owner && owner !== me());
    b.querySelector(".owner").textContent = !owner ? "free · host covers it" : owner === me() ? "you" : idx === 0 ? "host" : `cat ${idx + 1}`;
  }
  $("#hostOnly").classList.toggle("hidden", !isHost());
  $("#guestWait").classList.toggle("hidden", isHost());
  $("#btnShare").classList.toggle("hidden", net.mode !== "host");
}

function guestHandle(m) {
  switch (m.t) {
    case "lobby":
      applyLobby(m);
      if (app.screen === "start") show("lobby");
      break;
    case "busy":
      $("#guestWait").textContent = "A round is running. You join the next one.";
      break;
    case "start":
      startGame(m.roles, m.win, m.fur);
      break;
    case "roles":
      applyRoles(m.roles);
      break;
    case "snap":
      app.snap = m;
      break;
    case "ev":
      onEvent(m.ev);
      break;
    case "end":
      endGame();
      show("lobby");
      break;
    default:
  }
}

async function hostRoom() {
  Sound.unlock();
  enableGyro();
  err("");
  $("#btnHost").disabled = true;
  for (let i = 0; i < 4; i++) {
    const code = makeCode();
    try {
      await openRoom(code);
      setupHost(code);
      $("#btnHost").disabled = false;
      return;
    } catch (e) {
      if (e?.type !== "unavailable-id") {
        err("Could not open a pier: " + (e?.type || e?.message || "network error") + ". Try solo, or check the connection.");
        break;
      }
    }
  }
  $("#btnHost").disabled = false;
}
function setupHost(code) {
  app.code = code;
  app.players = [{ id: "host", fur: app.fur }];
  app.roles = { look: null, hand0: null, hand1: null };
  net.onMsg = hostHandle;
  net.onPeerJoin = peerJoined;
  net.onPeerLeave = peerLeft;
  broadcastLobby();
  show("lobby");
}
function playSolo() {
  Sound.unlock();
  enableGyro();
  close();
  setupHost(null);
}
async function join() {
  Sound.unlock();
  enableGyro();
  const code = $("#code").value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) {
    err("Enter the 4-letter pier code.");
    return;
  }
  err("Connecting…");
  $("#btnJoin").disabled = true;
  try {
    net.onMsg = guestHandle;
    net.onClose = () => {
      endGame();
      close();
      show("start");
      err("The pier closed or the connection dropped.");
    };
    await joinRoom(code);
    err("");
    toHost({ t: "hello", fur: app.fur });
  } catch (e) {
    close();
    err(e?.type === "peer-unavailable" ? `No pier with code ${code}.` : "Could not connect: " + (e?.type || e?.message || "network error"));
  }
  $("#btnJoin").disabled = false;
}
function leave() {
  endGame();
  close();
  show("start");
}

// ---------------------------------------------------------------- game start / end
function startHostGame() {
  Sound.unlock();
  enableGyro();
  const roles = { ...app.roles };
  for (const r of ROLES) if (!roles[r]) roles[r] = "host";
  app.roles = roles;
  const lookOwner = app.players.find((p) => p.id === roles.look) || app.players[0];
  const fur = lookOwner.fur;
  app.sim = new Sim({
    now: () => performance.now(),
    win: app.win,
    tipPos: () => tipWorld(),
    emit: (ev) => {
      broadcast({ t: "ev", ev });
      onEvent(ev);
    },
  });
  broadcast({ t: "start", roles, win: app.win, fur });
  startGame(roles, app.win, fur);
}
function applyRoles(roles) {
  app.roles = roles;
  app.mine = new Set(ROLES.filter((r) => roles[r] === me()));
  Sound.setSpeaker(app.mine.has("look"));
  document.body.classList.toggle("eyes", app.mine.has("look"));
  document.body.classList.toggle("paw0", app.mine.has("hand0"));
  document.body.classList.toggle("paw1", app.mine.has("hand1"));
  const roleText = [...app.mine].map((r) => ROLE_NAME[r]).join(" + ") || "Watching";
  $("#myRole").textContent = roleText;
  layout();
}
function startGame(roles, win, fur) {
  app.win = win;
  app.inGame = true;
  app.notes = [];
  app.snap = null;
  app.catFur = fur;
  setCat(fur);
  look.reset();
  applyRoles(roles);
  $("#msg").textContent = app.mine.has("look")
    ? "Hold the phone up like a camera. Aim at fish, the paws swipe ↑ together to cast."
    : "Watch your lane. Swipe ↑ together to cast, tap the beat when a fish is on.";
  show("game");
}
function endGame() {
  if (!app.inGame) return;
  app.inGame = false;
  app.sim = null;
  app.notes = [];
  app.snap = null;
  Sound.setSpeaker(false);
  window.speechSynthesis?.cancel();
  for (const m of fishMeshes.values()) scene.remove(m);
  fishMeshes.clear();
  bobber.visible = false;
  line.visible = false;
  fishRing.visible = false;
  reticle.visible = false;
  setMenuCat();
}
function quitGame() {
  if (net.mode === "guest") {
    leave();
    return;
  }
  endGame();
  app.roles = { look: null, hand0: null, hand1: null };
  broadcast({ t: "end" });
  broadcastLobby();
  show("lobby");
}

// ---------------------------------------------------------------- the cat
function setCat(fur) {
  if (app.cat) scene.remove(app.cat);
  app.cat = makeCat(fur);
  app.cat.position.copy(CAT_POS);
  scene.add(app.cat);
}
function setMenuCat() {
  setCat(app.fur);
}
function tipWorld() {
  return app.cat.userData.tip.getWorldPosition(new V3());
}

// ---------------------------------------------------------------- look (gyro or drag), only on the Eyes phone
const look = (() => {
  const st = { gyro: false, has: false, pending: true, yawOff: 0, yaw: 0, pitch: -0.2, qDev: new THREE.Quaternion(), q: new THREE.Quaternion(), keys: {} };
  const e = new THREE.Euler();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  const zee = new V3(0, 0, 1);
  const yAxis = new V3(0, 1, 0);
  const tq = new THREE.Quaternion();
  const yq = new THREE.Quaternion();
  st.onOrient = (ev) => {
    if (ev.alpha == null || ev.beta == null) return;
    const D = Math.PI / 180;
    const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    e.set(ev.beta * D, ev.alpha * D, -ev.gamma * D, "YXZ");
    st.qDev.setFromEuler(e).multiply(q1).multiply(q0.setFromAxisAngle(zee, -ang * D));
    if (!st.has) st.pending = true;
    st.has = true;
    if (st.pending) st.recenter();
  };
  st.recenter = () => {
    st.pending = false;
    if (st.has) st.yawOff = -yawOf(st.qDev);
    else {
      st.yaw = 0;
      st.pitch = -0.2;
    }
  };
  st.reset = () => {
    st.pending = true;
    st.recenter();
    st.q.setFromEuler(e.set(-0.2, 0, 0, "YXZ"));
  };
  st.drag = (dx, dy) => {
    if (st.has) st.yawOff -= dx * 0.005;
    else {
      st.yaw -= dx * 0.005;
      st.pitch = clamp(st.pitch - dy * 0.004, -1.2, 0.5);
    }
  };
  st.update = (dt) => {
    const k = st.keys;
    if (k.ArrowLeft) st.drag(-260 * dt, 0);
    if (k.ArrowRight) st.drag(260 * dt, 0);
    if (k.ArrowUp) st.drag(0, -260 * dt);
    if (k.ArrowDown) st.drag(0, 260 * dt);
    if (st.has) tq.copy(yq.setFromAxisAngle(yAxis, st.yawOff)).multiply(st.qDev);
    else tq.setFromEuler(e.set(st.pitch, st.yaw, 0, "YXZ"));
    st.q.slerp(tq, 1 - Math.exp(-dt * 18));
  };
  return st;
})();
async function enableGyro() {
  if (look.gyro) return;
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === "function") {
      const r = await D.requestPermission();
      if (r !== "granted") return;
    }
    window.addEventListener("deviceorientation", look.onOrient);
    look.gyro = true;
  } catch {
    /* drag fallback */
  }
}
let lookSendT = 0;
function sendLook(dt) {
  const assist = (app.mine.has("hand0") || app.mine.has("hand1")) && !look.has;
  if (isHost()) {
    app.sim?.setLook(look.q.toArray(), assist);
    return;
  }
  lookSendT -= dt;
  if (lookSendT <= 0) {
    lookSendT = 0.05;
    toHost({ t: "look", q: look.q.toArray().map((v) => +v.toFixed(4)), assist });
  }
}

// ---------------------------------------------------------------- events from the host
const speech = { until: 0 };
function onEvent(ev) {
  switch (ev.k) {
    case "say":
      $("#speaker").textContent = (ev.who === "gull" ? "🐦 " : "🐟 ") + ev.name;
      $("#speechText").textContent = ev.text;
      $("#speech").classList.remove("off");
      speech.until = performance.now() + Math.max(2600, ev.text.length * 70);
      if (ev.who === "gull") gull.talk = Math.min(3, ev.text.length * 0.06);
      Sound.speak(ev.text, ev.voice);
      break;
    case "msg":
      $("#msg").textContent = ev.text;
      break;
    case "sfx":
      Sound.world(ev.n, ev.a);
      break;
    case "ripple":
      ripple(new V3(ev.x, 0, ev.z), ev.s);
      break;
    case "pop":
      popCenter(ev.text, ev.q > 0.75 ? "#3fae6a" : ev.q > 0.4 ? "#d99a1e" : "#d9534f");
      break;
    case "notes":
      app.notes = ev.notes.filter((n) => app.mine.has("hand" + n.lane)).map((n) => ({ ...n, j: null, jt: 0 }));
      break;
    case "notesStop":
      app.notes = [];
      break;
    case "caught": {
      const el = $("#yarnPop");
      el.textContent = `+${SPECIES[ev.sp].yarn} 🧶`;
      el.classList.remove("go");
      void el.offsetWidth;
      el.classList.add("go");
      break;
    }
    default:
  }
}

// ---------------------------------------------------------------- paws: pads, lanes, local judging
const LANE_COL = ["#5b9cf0", "#f0975b"];
const lanePops = [];
let centerPop = null;
const laneFlash = [0, 0];
function myLanes() {
  return [0, 1].filter((l) => app.mine.has("hand" + l));
}
function popLane(lane, kind) {
  const txt = { perfect: "PURRFECT", good: "GOOD", miss: "MISS", stray: "·" }[kind];
  const col = { perfect: "#3fae6a", good: "#d99a1e", miss: "#d9534f", stray: "#a89a90" }[kind];
  lanePops.push({ lane, txt, col, t: performance.now() });
}
function popCenter(txt, col) {
  centerPop = { txt, col, t: performance.now() };
}
function laneHasNotes(lane) {
  return app.notes.some((n) => n.lane === lane && !n.j);
}
function judgeTap(lane) {
  const t = hostNow();
  const w = app.win;
  let best = null;
  let bd = 1e9;
  for (const n of app.notes) {
    if (n.j || n.lane !== lane) continue;
    const d = Math.abs(t - n.t);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  if (best && bd <= w) {
    const kind = bd <= w * 0.4 ? "perfect" : "good";
    best.j = kind;
    best.jt = t;
    Sound.local("tock", kind);
    popLane(lane, kind);
    toHost({ t: "judge", id: best.id, kind });
  } else {
    Sound.local("tock", "stray");
    popLane(lane, "stray");
    toHost({ t: "judge", id: 0, kind: "stray" });
  }
}
function checkMisses() {
  const t = hostNow();
  for (const n of app.notes) {
    if (!n.j && t > n.t + app.win) {
      n.j = "miss";
      n.jt = t;
      Sound.local("tock", "miss");
      popLane(n.lane, "miss");
      toHost({ t: "judge", id: n.id, kind: "miss" });
    }
  }
  app.notes = app.notes.filter((n) => !n.j || t - n.jt < 400);
}
function padDown(lane) {
  Sound.unlock();
  laneFlash[lane] = performance.now();
  if (!app.inGame || !app.mine.has("hand" + lane)) return;
  if (laneHasNotes(lane)) judgeTap(lane);
  else {
    Sound.local("tock", "good");
    toHost({ t: "tap", lane, at: hostNow() });
  }
}
function padSwipe(lane, dir, speed) {
  if (!app.inGame || !app.mine.has("hand" + lane)) return;
  toHost({ t: "swipe", lane, dir, speed, at: hostNow() });
}
function setupPad(el, lane) {
  const active = new Map();
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    active.set(e.pointerId, { y: e.clientY, x: e.clientX, t: performance.now() });
    el.classList.add("down");
    padDown(lane);
  });
  const end = (e, cancel) => {
    const s = active.get(e.pointerId);
    if (!s) return;
    active.delete(e.pointerId);
    if (!active.size) el.classList.remove("down");
    if (cancel) return;
    const dy = e.clientY - s.y;
    const dt = Math.max(16, performance.now() - s.t);
    if (Math.abs(dy) > 24 && dt < 700 && Math.abs(dy) > Math.abs(e.clientX - s.x) * 0.8)
      padSwipe(lane, dy < 0 ? "up" : "down", Math.abs(dy) / innerHeight / (dt / 1000));
  };
  el.addEventListener("pointerup", (e) => end(e, false));
  el.addEventListener("pointercancel", (e) => end(e, true));
}
setupPad($("#pad0"), 0);
setupPad($("#pad1"), 1);

const lanesCanvas = $("#lanes");
const lx = lanesCanvas.getContext("2d");
function rr(x, y, w, h, r) {
  lx.beginPath();
  lx.moveTo(x + r, y);
  lx.arcTo(x + w, y, x + w, y + h, r);
  lx.arcTo(x + w, y + h, x, y + h, r);
  lx.arcTo(x, y + h, x, y, r);
  lx.arcTo(x, y, x + w, y, r);
  lx.closePath();
}
function lanePrompt(ph) {
  if (ph === "aim") return "SWIPE ↑";
  if (ph === "wait") return "wait…  (↑ recast)";
  if (ph === "nibble") return "wait…";
  if (ph === "bite") return "TAP!";
  return "";
}
function drawLanes() {
  const lanes = myLanes();
  if (!lanes.length) return;
  const dpr = Math.min(devicePixelRatio, 2);
  const cw = lanesCanvas.clientWidth;
  const ch = lanesCanvas.clientHeight;
  if (lanesCanvas.width !== Math.round(cw * dpr) || lanesCanvas.height !== Math.round(ch * dpr)) {
    lanesCanvas.width = Math.round(cw * dpr);
    lanesCanvas.height = Math.round(ch * dpr);
  }
  lx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lx.clearRect(0, 0, cw, ch);
  const lw = cw / lanes.length;
  const hitY = ch - 16;
  const tn = performance.now();
  const t = hostNow();
  const snap = app.snap;
  const on = !snap || snap.on;
  const font = (px) => `800 ${px}px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif`;
  lx.textAlign = "center";
  lx.textBaseline = "middle";
  lanes.forEach((lane, col) => {
    const x0 = col * lw;
    const fl = Math.max(0, 1 - (tn - laneFlash[lane]) / 200);
    lx.fillStyle = LANE_COL[lane];
    lx.globalAlpha = 0.14 + fl * 0.25;
    rr(x0 + 6, 4, lw - 12, ch - 8, 18);
    lx.fill();
    lx.globalAlpha = 1;
    lx.fillStyle = "#fffaf2";
    rr(x0 + 14, hitY - 4, lw - 28, 8, 4);
    lx.fill();
    lx.strokeStyle = LANE_COL[lane];
    lx.lineWidth = 2;
    lx.stroke();
    const notes = app.notes.filter((n) => n.lane === lane);
    if (notes.length) {
      for (const n of notes) {
        const y = hitY - ((n.t - t) / 1400) * (hitY - 8);
        if (y < -24 || y > ch + 24) continue;
        let a = 1;
        if (n.j && n.j !== "miss") a = Math.max(0, 1 - (t - n.jt) / 250);
        if (n.j === "miss") a = 0.35;
        lx.globalAlpha = a;
        const nw = Math.min(lw * 0.5, 150);
        const h = n.j && n.j !== "miss" ? 26 : 20;
        lx.fillStyle = !on || n.j === "miss" ? "#b9b0a8" : LANE_COL[lane];
        rr(x0 + (lw - nw) / 2, y - h / 2, nw, h, 10);
        lx.fill();
        lx.strokeStyle = "#fffaf2";
        lx.lineWidth = 3;
        lx.stroke();
        lx.fillStyle = "#fffaf2";
        lx.font = font(13);
        lx.fillText(n.dbl ? "🐾 TOGETHER" : "🐾", x0 + lw / 2, y + 1);
      }
      lx.globalAlpha = 1;
      if (!on) {
        lx.fillStyle = "#d9534f";
        lx.font = font(15);
        lx.fillText("EYES LOST THE FISH", x0 + lw / 2, 22);
      }
    } else if (snap) {
      let txt = lanePrompt(snap.ph);
      let c = "rgba(94,68,58,.55)";
      if (snap.ph === "bite") c = Math.floor(tn / 150) % 2 ? "#d9534f" : LANE_COL[lane];
      if (snap.pend >= 0 && (snap.ph === "aim" || snap.ph === "wait")) {
        if (snap.pend === lane) {
          txt = "✓ waiting for the other paw…";
          c = LANE_COL[lane];
        } else {
          txt = "NOW! SWIPE ↑";
          c = Math.floor(tn / 150) % 2 ? "#d9534f" : LANE_COL[lane];
        }
      }
      lx.fillStyle = c;
      lx.font = font(Math.min(22, lw / 9));
      lx.fillText(txt, x0 + lw / 2, ch * 0.45);
    }
  });
  for (let i = lanePops.length - 1; i >= 0; i--) {
    const p = lanePops[i];
    const age = (tn - p.t) / 1000;
    const col = lanes.indexOf(p.lane);
    if (age > 0.7 || col < 0) {
      lanePops.splice(i, 1);
      continue;
    }
    lx.globalAlpha = 1 - age / 0.7;
    lx.fillStyle = p.col;
    lx.font = font(16);
    lx.fillText(p.txt, col * lw + lw / 2, hitY - 34 - age * 40);
  }
  lx.globalAlpha = 1;
}
function drawCenterPop() {
  const el = $("#pop");
  if (centerPop && performance.now() - centerPop.t < 1500) {
    if (el.textContent !== centerPop.txt) el.textContent = centerPop.txt;
    el.style.color = centerPop.col;
    el.classList.add("on");
  } else el.classList.remove("on");
}

// ---------------------------------------------------------------- inputs: drag look, keys
const view = $("#view");
let drag = null;
view.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button") || !app.inGame || !app.mine.has("look")) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try {
    view.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
});
view.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  look.drag(e.clientX - drag.x, e.clientY - drag.y);
  drag.x = e.clientX;
  drag.y = e.clientY;
});
view.addEventListener("pointerup", () => (drag = null));
view.addEventListener("pointercancel", () => (drag = null));
const KEYS = { f: ["tap", 0], j: ["tap", 1], r: ["up", 0], u: ["up", 1] };
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input")) return;
  if (e.key.startsWith("Arrow")) {
    look.keys[e.key] = true;
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  const k = KEYS[e.key.toLowerCase()];
  if (!k) return;
  const lane = k[1];
  const pad = $("#pad" + lane);
  pad.classList.add("down");
  setTimeout(() => pad.classList.remove("down"), 90);
  padDown(lane);
  if (k[0] === "up") padSwipe(lane, "up", 2);
});
addEventListener("keyup", (e) => {
  if (e.key.startsWith("Arrow")) look.keys[e.key] = false;
});

// ---------------------------------------------------------------- buttons
$("#btnHost").onclick = hostRoom;
$("#btnJoin").onclick = join;
$("#btnSolo").onclick = playSolo;
$("#code").addEventListener("keydown", (e) => e.key === "Enter" && join());
$("#btnLeave").onclick = leave;
$("#btnStart").onclick = startHostGame;
$("#quit").onclick = quitGame;
$("#recenter").onclick = () => look.recenter();
$("#btnShare").onclick = async () => {
  const u = new URL(location.href);
  u.search = "";
  u.searchParams.set("room", app.code);
  const sig = new URLSearchParams(location.search).get("signal");
  if (sig) u.searchParams.set("signal", sig);
  const url = u.toString();
  try {
    if (navigator.share) await navigator.share({ title: "Catch Lab", text: `Join my pier: ${app.code}`, url });
    else {
      await navigator.clipboard.writeText(url);
      $("#btnShare").textContent = "✓ Link copied";
    }
  } catch {
    /* cancelled */
  }
};
for (const b of $$(".role")) {
  b.onclick = () => {
    Sound.unlock();
    if (b.dataset.role === "look") enableGyro();
    toHost({ t: "claim", role: b.dataset.role });
  };
}
$("#win").addEventListener("input", () => {
  app.win = Number($("#win").value);
  store.set("win", app.win);
  broadcastLobby();
});
{
  const room = new URLSearchParams(location.search).get("room");
  if (room) {
    $("#code").value = room.toUpperCase();
    $("#btnJoin").classList.add("pulse");
  }
}

// ---------------------------------------------------------------- render: apply snapshot to the scene
const fishMeshes = new Map();
function applySnap(dt) {
  const s = app.snap;
  if (!s) return;
  const seen = new Set();
  const k = 1 - Math.exp(-dt * 14);
  for (const [id, sp, x, y, z, yaw, pitch, hooked] of s.fish) {
    seen.add(id);
    let m = fishMeshes.get(id);
    if (!m) {
      m = makeFish(sp);
      m.position.set(x, y, z);
      m.rotation.order = "YXZ";
      m.userData.ph = Math.random() * 9;
      fishMeshes.set(id, m);
      scene.add(m);
    }
    m.position.lerp(new V3(x, y, z), isHost() ? 1 : k);
    let d = yaw - m.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    m.rotation.y += d * (isHost() ? 1 : k);
    m.rotation.x = -pitch;
    m.userData.ph += dt * (hooked ? 22 : 8);
    m.userData.tail.rotation.y = Math.sin(m.userData.ph) * (hooked ? 0.7 : 0.45);
    m.rotation.z = hooked ? Math.sin(m.userData.ph * 0.5) * 0.5 : 0;
  }
  for (const [id, m] of fishMeshes) {
    if (!seen.has(id)) {
      scene.remove(m);
      fishMeshes.delete(id);
    }
  }
  // bobber and line
  if (s.bob) {
    const target = new V3(...s.bob);
    if (!bobber.visible) bobber.position.copy(target);
    bobber.position.lerp(target, isHost() ? 1 : k);
    bobber.visible = true;
    line.visible = true;
    updateLine(tipWorld(), bobber.position.clone().setY(bobber.position.y + 0.06), s.ph === "fight" ? 0.05 : 0.35);
  } else {
    bobber.visible = false;
    line.visible = false;
  }
  // hooked fish marker
  const hm = s.hk ? fishMeshes.get(s.hk) : null;
  if (hm && s.ph === "fight") {
    fishRing.visible = true;
    fishRing.position.set(hm.position.x, WATER_Y + 0.08, hm.position.z);
    fishRing.scale.setScalar(0.85 + Math.sin(performance.now() / 150) * 0.05);
    fishRing.material.color.set(s.on ? 0x7dffa8 : 0xff7a7a);
  } else fishRing.visible = false;
  // HUD
  $("#yarn").textContent = `🧶 ${s.yarn}`;
  $("#count").textContent = `🐟 ${s.n}`;
  const fight = s.ph === "fight";
  document.body.classList.toggle("fighting", fight);
  $("#bars").classList.toggle("hidden", !fight);
  if (fight) {
    $("#reelBar").style.width = s.prog * 100 + "%";
    $("#tenBar").style.width = s.ten * 100 + "%";
  }
  const hint = $("#roleHint");
  if (app.mine.has("look")) {
    hint.textContent = fight ? (s.on ? "👀 Keep the fish in the circle!" : "👀 Find the fish!") : s.ph === "aim" || s.ph === "wait" ? "👀 Aim near jumping fish" : "";
    hint.classList.toggle("alert", fight && !s.on);
  } else hint.textContent = "";
  // off-screen arrow pointing at the hooked fish
  const arrow = $("#arrow");
  if (hm && fight) {
    const p = hm.position.clone().project(camera);
    const behind = p.z > 1;
    const off = behind || Math.abs(p.x) > 0.92 || Math.abs(p.y) > 0.88;
    arrow.classList.toggle("hidden", !off);
    if (off) {
      let ax = behind ? -p.x : p.x;
      let ay = behind ? -p.y : p.y;
      const m = Math.max(Math.abs(ax), Math.abs(ay)) || 1;
      ax /= m;
      ay /= m;
      const w = view.clientWidth;
      const h = view.clientHeight;
      arrow.style.left = `${(ax * 0.42 + 0.5) * w}px`;
      arrow.style.top = `${(-ay * 0.4 + 0.5) * h}px`;
      arrow.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(-ay, ax)}rad)`;
    }
  } else arrow.classList.add("hidden");
}

// ---------------------------------------------------------------- layout & loop
function layout() {
  const hands = app.inGame && myLanes().length > 0;
  document.body.classList.toggle("hands", hands);
  document.body.classList.toggle("onehand", hands && myLanes().length === 1);
  requestAnimationFrame(() => resizeWorld(view.clientWidth, view.clientHeight));
}
addEventListener("resize", layout);

let last = performance.now();
let clock = 0;
let snapSendT = 0;
const camQ = new THREE.Quaternion();
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  if (app.inGame) {
    if (app.mine.has("look")) {
      look.update(dt);
      camQ.copy(look.q);
      sendLook(dt);
    } else if (app.snap) camQ.slerp(new THREE.Quaternion().fromArray(app.snap.q), 1 - Math.exp(-dt * 12));
    camera.quaternion.copy(camQ);
    cameraPos(camQ, camera.position);
    // the cat turns with the look
    const yaw = yawOf(camQ);
    let d = yaw - app.cat.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    app.cat.rotation.y += d * Math.min(1, dt * 8);
    const ph = app.snap?.ph;
    animateCat(app.cat, clock, ph === "fight" ? 1 : ph === "bite" || ph === "nibble" ? 0.4 : 0);
    app.cat.updateMatrixWorld(true);
    if (app.sim) {
      app.sim.update(dt);
      app.snap = app.sim.snapshot();
      snapSendT -= dt;
      if (snapSendT <= 0 && net.mode === "host") {
        snapSendT = 1 / 15;
        broadcast(app.snap);
      }
    }
    applySnap(dt);
    const ap = app.snap && (app.snap.ph === "aim" || app.snap.ph === "wait") ? aimPoint(camQ) : null;
    reticle.visible = !!ap;
    if (ap) {
      reticle.position.set(ap.x, WATER_Y + 0.08, ap.z);
      reticle.scale.setScalar(0.6 + Math.sin(clock * 3) * 0.04);
    }
    $("#cross").classList.toggle("hidden", !app.mine.has("look"));
    checkMisses();
    drawLanes();
    $("#lookMode").textContent = app.mine.has("look") ? (look.has ? "📱" : "👆") : net.rtt != null ? `${net.rtt} ms` : "";
  } else {
    const a = clock * 0.06;
    camera.position.set(CAT_POS.x + Math.sin(a) * 4.5, 2.6, CAT_POS.z + 3 + Math.cos(a) * 2.5);
    camera.lookAt(CAT_POS.x, CAT_POS.y + 0.6, CAT_POS.z - 3);
    animateCat(app.cat, clock, 0);
  }
  camera.updateMatrixWorld();
  animateGull(dt, clock, camera.position);
  updateWorld(dt, clock);
  if (now > speech.until) $("#speech").classList.add("off");
  drawCenterPop();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

renderFurs();
setMenuCat();
show("start");
requestAnimationFrame(frame);

// debug handle for automated smoke tests
window.__catchLab = { app, net, look, padDown };
