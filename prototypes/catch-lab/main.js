// Catch Lab: a throwaway prototype to feel out catch mechanics for the co-op cat fishing game.
// One phone, three roles: the view (gyro or drag) and two hands (blue and orange pads).
import * as THREE from "three";

const V3 = THREE.Vector3;
const $ = (s) => document.querySelector(s);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const now = () => performance.now();
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------------------------------------------------------------- settings & stats
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem("catchlab." + k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("catchlab." + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
const settings = { win: store.get("win", 140) };
const W = () => settings.win; // sync window in ms
const pairMs = () => Math.max(600, W() * 4);
const syncQ = (dt) => clamp(1 - dt / (W() * 3), 0, 1);

const MODES_INFO = { handnet: "Hand net", castnet: "Cast net", rod: "Rod", boat: "Boat" };
const stats = {};
const st = (m) =>
  (stats[m] ??= { tries: 0, catches: 0, yarn: 0, sync: [], fizzles: 0, hits: 0, notes: 0 });

// ---------------------------------------------------------------- world constants
const LAKE = { cx: 0, cz: -45, rx: 55, rz: 45 };
const WATER_Y = -0.15;
const FISH_Y = -0.55;
const DOCK_CAM = new V3(0, 1.45, -3.7);
const inLake = (p, m = 0) => ((p.x - LAKE.cx) / (LAKE.rx - m)) ** 2 + ((p.z - LAKE.cz) / (LAKE.rz - m)) ** 2 < 1;
function randomLakePoint(minD = 0, maxD = 999, from = DOCK_CAM) {
  for (let i = 0; i < 80; i++) {
    const p = new V3(LAKE.cx + rand(-1, 1) * LAKE.rx, FISH_Y, LAKE.cz + rand(-1, 1) * LAKE.rz);
    const d = hdist(p, from);
    if (inLake(p, 3) && d >= minD && d <= maxD) return p;
  }
  return new V3(LAKE.cx, FISH_Y, LAKE.cz);
}

const SPECIES = [
  { name: "Minnow", color: 0xa9bfcc, size: 0.22, speed: 1.6, yarn: 1, weight: 40, notes: 5, tempo: 0.5 },
  { name: "Perch", color: 0x8fae4a, size: 0.33, speed: 1.4, yarn: 3, weight: 30, notes: 6, tempo: 0.46 },
  { name: "Trout", color: 0xd0806b, size: 0.45, speed: 1.9, yarn: 6, weight: 20, notes: 8, tempo: 0.42 },
  { name: "Golden Carp", color: 0xf4b41a, size: 0.58, speed: 2.2, yarn: 15, weight: 7, notes: 10, tempo: 0.36 },
];
function pickSpecies() {
  let r = Math.random() * SPECIES.reduce((s, x) => s + x.weight, 0);
  for (const sp of SPECIES) if ((r -= sp.weight) <= 0) return sp;
  return SPECIES[0];
}

// ---------------------------------------------------------------- sound (all Web Audio, no files)
const Sound = (() => {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  function init() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // gentle lake ambience
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    s.connect(f).connect(g).connect(master);
    s.start();
  }
  function env(g, t, vol, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function tone(freq, dur, type = "sine", vol = 0.3, when = 0, glideTo = null) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    env(g, t, vol, dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function noise(dur, { type = "lowpass", freq = 1000, freqTo = null, q = 1, vol = 0.3, when = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, vol, dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }
  return {
    init,
    tap(kind) {
      if (kind === "perfect") tone(1318, 0.09, "triangle", 0.25);
      else if (kind === "good") tone(988, 0.09, "triangle", 0.2);
      else if (kind === "miss") tone(150, 0.22, "square", 0.08, 0, 90);
      else tone(320, 0.05, "square", 0.04);
    },
    splash(big = false, vol = 0.5) {
      noise(big ? 0.7 : 0.35, { freq: 3500, freqTo: 250, vol });
      if (big) noise(0.4, { type: "bandpass", freq: 600, freqTo: 200, q: 2, vol: vol * 0.6, when: 0.05 });
    },
    whoosh() {
      noise(0.45, { type: "bandpass", freq: 350, freqTo: 2600, q: 2.5, vol: 0.45 });
    },
    plop() {
      tone(700, 0.12, "sine", 0.3, 0, 180);
    },
    bite() {
      tone(880, 0.1, "square", 0.12);
      tone(1175, 0.16, "square", 0.12, 0.11);
    },
    catch() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, "triangle", 0.22, i * 0.085));
    },
    snap() {
      noise(0.06, { type: "highpass", freq: 2500, vol: 0.7 });
      tone(240, 0.35, "sawtooth", 0.1, 0.02, 60);
    },
    fail() {
      tone(392, 0.16, "triangle", 0.18);
      tone(311, 0.16, "triangle", 0.18, 0.15);
      tone(233, 0.35, "triangle", 0.18, 0.3);
    },
    paddle() {
      noise(0.35, { type: "bandpass", freq: 1100, freqTo: 280, q: 1.3, vol: 0.35 });
    },
    bump() {
      noise(0.25, { type: "lowpass", freq: 260, vol: 0.5 });
    },
    // Gibberish voice: one blip per syllable, pitched per creature (Animal-Crossing style babble)
    voice(kind, text) {
      if (!ctx) return 0;
      const syl = clamp(Math.round(text.length / 4.5), 3, 16);
      let t = 0;
      const base = kind === "gull" ? rand(650, 850) : rand(170, 260);
      for (let i = 0; i < syl; i++) {
        const d = rand(0.06, 0.12);
        if (kind === "gull") {
          const f = base * rand(0.8, 1.35);
          tone(f, d, "sawtooth", 0.055, t, f * rand(0.65, 1.25));
          tone(f * 2, d * 0.7, "square", 0.015, t);
        } else {
          const f = base * rand(0.85, 1.25);
          tone(f, d * 1.3, "sine", 0.28, t, f * rand(1.4, 2.0)); // blub = rising bubble
        }
        t += d + rand(0.015, 0.045);
        if (i % 4 === 3) t += 0.06;
      }
      return t;
    },
  };
})();

// ---------------------------------------------------------------- talking critters
const LINES = {
  start: ["Oh great. Cats. With nets.", "Welcome to my lake. Try not to fall in.", "Show me some teamwork, furballs!"],
  missDip: ["Swish! You caught... water. Congrats.", "Did you two even talk before this?", "Lead the fish, kittens. LEAD it."],
  fizzle: ["Together means AT THE SAME TIME.", "That was a solo. Nobody asked for a solo.", "One paw at a time is how you fall in."],
  catchSmall: ["A minnow! Call the newspapers.", "Cute. I'd use that as a toothpick.", "Small, but it counts. Barely."],
  catchMid: ["Not bad... for land-dwellers.", "Ooh, I'd eat that. Just saying.", "Finally, some teamwork!"],
  catchBig: ["GOLDEN CARP! I'd steal it if I had hands.", "Now THAT is a fish. I'm jealous.", "Somebody frame this moment!"],
  escape: ["Rhythm, people! RHYTHM!", "It wriggled free. Like my last diet.", "Bye bye, dinner."],
  snap: ["Snap! Like my patience.", "That line had a family, you know."],
  early: ["Too early! You scared it to Norway.", "Patience, whiskers. Patience."],
  tooFar: ["That net is not a fishing ROCKET.", "You'd need longer arms. Or a boat."],
  shore: ["You fished a bush. Impressive.", "The reeds thank you for your interest."],
  short: ["That throw had the power of a sneeze.", "Swipe like you MEAN it!"],
  noBite: ["Nobody's home there. Look for jumping fish.", "Casting at empty water. Bold strategy."],
  stolen: ["It stole the bait! Classic.", "Free snack, thanks to you two."],
  drift: ["Left, right, left, right! Not left, left, panic!", "You're rowing in circles. Literally."],
  idle: ["Fish don't jump into nets by themselves.", "Watch for splashes, geniuses.", "Any time today would be lovely."],
};
const FISH_LINES = {
  caught: ["Unhand me, you fluffy monsters!", "I demand a lawyer!", "This is SO embarrassing."],
  escape: ["So long, suckers!", "Nice try, furballs!", "Blub you very much!"],
  bait: ["Ooh... a snack? Don't mind if I do.", "Free worm? Suspicious. Delicious."],
};
const speech = { until: 0, last: {}, lastGull: 0, lastAny: now() };
function say(who, key, opts = {}) {
  const pool = who === "gull" ? LINES[key] : FISH_LINES[key];
  if (!pool) return;
  const t = now();
  if (!opts.force && who === "gull" && t - speech.lastGull < 3500) return;
  let line = pick(pool);
  if (pool.length > 1 && line === speech.last[key]) line = pick(pool.filter((l) => l !== line));
  speech.last[key] = line;
  const name = who === "gull" ? "🐦 Gus the Gull" : "🐟 " + (opts.name || "Fish");
  $("#speaker").textContent = name;
  $("#speechText").textContent = line;
  $("#speech").classList.remove("off");
  const dur = Sound.voice(who === "gull" ? "gull" : "fish", line);
  speech.until = t + Math.max(2600, dur * 1000 + 1400);
  speech.lastAny = t;
  if (who === "gull") {
    speech.lastGull = t;
    gull.talk = Math.max(dur, 0.8);
  }
}
function sayLater(ms, who, key, opts) {
  setTimeout(() => game.mode && say(who, key, { force: true, ...opts }), ms);
}

// ---------------------------------------------------------------- renderer & scene
const canvas3d = $("#c3d");
const renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const SKY = 0xbfe3f2;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 55, 175);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 400);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x4d6b3a, 1.7));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.position.set(30, 60, 20);
scene.add(sun);

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

function buildWorld() {
  const ellipse = (rx, rz, Cls) => {
    const p = new Cls();
    p.absellipse(LAKE.cx, -LAKE.cz, rx, rz, 0, Math.PI * 2, false);
    return p;
  };
  const ground = new THREE.Shape();
  ground.moveTo(-260, -260);
  ground.lineTo(260, -260);
  ground.lineTo(260, 260);
  ground.lineTo(-260, 260);
  ground.lineTo(-260, -260);
  ground.holes.push(ellipse(LAKE.rx + 3, LAKE.rz + 3, THREE.Path));
  const gg = new THREE.ShapeGeometry(ground, 64);
  gg.rotateX(-Math.PI / 2);
  const gm = new THREE.Mesh(gg, lambert(0x7db368));
  gm.position.y = 0.06;
  scene.add(gm);

  const sand = ellipse(LAKE.rx + 3, LAKE.rz + 3, THREE.Shape);
  sand.holes.push(ellipse(LAKE.rx, LAKE.rz, THREE.Path));
  const sg = new THREE.ShapeGeometry(sand, 64);
  sg.rotateX(-Math.PI / 2);
  scene.add(new THREE.Mesh(sg, lambert(0xd9c690)));

  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(140, 120).rotateX(-Math.PI / 2), lambert(0x2f5d52));
  bottom.position.set(LAKE.cx, -2.2, LAKE.cz);
  scene.add(bottom);

  // trees, rocks, reeds, hills
  const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 1.6, 6);
  const leafG = new THREE.ConeGeometry(1.6, 3.2, 7);
  const trunkM = lambert(0x7a5434);
  const leafMs = [lambert(0x2f7d4a), lambert(0x3c8f45), lambert(0x276b45)];
  for (let i = 0; i < 110; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(1.1, 2.0);
    const x = LAKE.cx + Math.cos(a) * LAKE.rx * k;
    const z = LAKE.cz + Math.sin(a) * LAKE.rz * k;
    if (Math.hypot(x, z) < 9) continue;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkG, trunkM);
    trunk.position.y = 0.8;
    const lm = pick(leafMs);
    const l1 = new THREE.Mesh(leafG, lm);
    l1.position.y = 2.7;
    const l2 = new THREE.Mesh(leafG, lm);
    l2.position.y = 3.9;
    l2.scale.setScalar(0.7);
    tree.add(trunk, l1, l2);
    tree.position.set(x, 0, z);
    tree.scale.setScalar(rand(0.8, 1.7));
    tree.rotation.y = rand(0, 6);
    scene.add(tree);
  }
  const rockG = new THREE.DodecahedronGeometry(1, 0);
  const rockM = lambert(0x8c8f93);
  for (let i = 0; i < 26; i++) {
    const a = rand(0, Math.PI * 2);
    const k = rand(0.99, 1.12);
    const r = new THREE.Mesh(rockG, rockM);
    r.position.set(LAKE.cx + Math.cos(a) * LAKE.rx * k, 0, LAKE.cz + Math.sin(a) * LAKE.rz * k);
    r.scale.set(rand(0.4, 1.3), rand(0.3, 0.8), rand(0.4, 1.2));
    r.rotation.set(rand(0, 3), rand(0, 3), 0);
    if (Math.hypot(r.position.x, r.position.z) > 4) scene.add(r);
  }
  const reedG = new THREE.CylinderGeometry(0.025, 0.04, 1.6, 4);
  const reedM = lambert(0x6f8f3a);
  const headG = new THREE.CylinderGeometry(0.07, 0.07, 0.3, 5);
  const headM = lambert(0x5b3a22);
  for (let i = 0; i < 34; i++) {
    const a = rand(0, Math.PI * 2);
    const cx = LAKE.cx + Math.cos(a) * LAKE.rx * 0.985;
    const cz = LAKE.cz + Math.sin(a) * LAKE.rz * 0.985;
    if (Math.hypot(cx, cz) < 6) continue;
    for (let j = 0; j < 6; j++) {
      const reed = new THREE.Group();
      const s = new THREE.Mesh(reedG, reedM);
      s.position.y = 0.6;
      const h = new THREE.Mesh(headG, headM);
      h.position.y = 1.35;
      reed.add(s, h);
      reed.position.set(cx + rand(-1, 1), -0.2, cz + rand(-1, 1));
      reed.rotation.set(rand(-0.15, 0.15), 0, rand(-0.15, 0.15));
      reed.scale.setScalar(rand(0.7, 1.2));
      scene.add(reed);
    }
  }
  const hillM = lambert(0x6f9a6a);
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + rand(-1.4, 1.4);
    const h = new THREE.Mesh(new THREE.ConeGeometry(rand(25, 45), rand(14, 30), 7), hillM);
    h.position.set(LAKE.cx + Math.cos(a) * 140, 0, LAKE.cz + Math.sin(a) * 120);
    scene.add(h);
  }

  // dock
  const wood = lambert(0x9b6b43);
  const planks = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 7.6), wood);
  planks.position.set(0, 0.22, -0.6);
  scene.add(planks);
  const postG = new THREE.CylinderGeometry(0.1, 0.1, 2, 6);
  for (const [x, z] of [[-0.85, -4.3], [0.85, -4.3], [-0.85, -1.5], [0.85, -1.5]]) {
    const p = new THREE.Mesh(postG, wood);
    p.position.set(x, -0.6, z);
    scene.add(p);
  }
}
buildWorld();

// water: flat-shaded low-poly waves
const waterGeo = new THREE.PlaneGeometry(130, 110, 60, 52);
waterGeo.rotateX(-Math.PI / 2);
const waterBase = waterGeo.attributes.position.array.slice();
const water = new THREE.Mesh(
  waterGeo,
  new THREE.MeshPhongMaterial({
    color: 0x3b8fb5, transparent: true, opacity: 0.62, flatShading: true, shininess: 90, specular: 0xaad8ff,
  }),
);
water.position.set(LAKE.cx, WATER_Y, LAKE.cz);
scene.add(water);
function updateWater(t) {
  const p = waterGeo.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    const x = waterBase[i];
    const z = waterBase[i + 2];
    p[i + 1] = Math.sin(x * 0.27 + t * 1.3) * 0.05 + Math.cos(z * 0.31 + t * 1.05) * 0.045;
  }
  waterGeo.attributes.position.needsUpdate = true;
}

// gull on a post at the end of the dock
const gull = (() => {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.6, 6), lambert(0x8a5d3a));
  post.position.y = -0.1;
  g.add(post);
  const bird = new THREE.Group();
  bird.position.y = 0.78;
  const white = lambert(0xf7f7f2);
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), white);
  body.scale.set(0.2, 0.18, 0.32);
  body.position.y = 0.12;
  const head = new THREE.Group();
  head.position.set(0, 0.36, 0.18);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), white);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 5).rotateX(Math.PI / 2), lambert(0xf0a020));
  beak.position.z = 0.16;
  const eyeM = lambert(0x111111);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), eyeM);
    e.position.set(s * 0.08, 0.04, 0.07);
    head.add(e);
  }
  head.add(skull, beak);
  const wingM = lambert(0x9aa3ab);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), wingM);
    w.scale.set(0.05, 0.12, 0.28);
    w.position.set(s * 0.19, 0.16, -0.03);
    bird.add(w);
  }
  bird.add(body, head);
  g.add(bird);
  g.position.set(1.1, 0.1, -4.25);
  scene.add(g);
  return { g, head, talk: 0 };
})();
function updateGull(dt) {
  const target = camera.position;
  gull.g.rotation.y = Math.atan2(target.x - gull.g.position.x, target.z - gull.g.position.z);
  gull.talk = Math.max(0, gull.talk - dt);
  gull.head.rotation.x = gull.talk > 0 ? Math.sin(now() / 60) * 0.25 - 0.1 : 0;
}

// ripples
const rippleGeo = new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2);
const ripples = [];
function ripple(p, size = 1, life = 1.3) {
  const m = new THREE.Mesh(
    rippleGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  m.position.set(p.x, WATER_Y + 0.06, p.z);
  scene.add(m);
  ripples.push({ m, t: 0, life, size });
}
function updateRipples(dt) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.t += dt;
    const k = r.t / r.life;
    r.m.scale.setScalar(r.size * (0.2 + k * 1.6));
    r.m.material.opacity = 0.7 * (1 - k);
    if (k >= 1) {
      scene.remove(r.m);
      r.m.material.dispose();
      ripples.splice(i, 1);
    }
  }
}
function splashAt(p, big = false) {
  ripple(p, big ? 1.4 : 0.8);
  setTimeout(() => ripple(p, big ? 0.9 : 0.5, 1), 150);
  const d = hdist(p, camera.position);
  Sound.splash(big, clamp(0.7 - d / 60, 0.05, 0.7));
}

// aim reticle on the water
const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x5cff8a, transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }),
);
reticle.renderOrder = 5;
reticle.visible = false;
scene.add(reticle);

// ---------------------------------------------------------------- fish
const fishes = [];
const schools = [];
const fishMats = new Map();
const bodyGeo = new THREE.SphereGeometry(1, 10, 7);
const tailGeo = new THREE.ConeGeometry(1, 1, 4).rotateX(Math.PI / 2);
const eyeGeo = new THREE.SphereGeometry(1, 6, 4);
function fishMesh(sp) {
  if (!fishMats.has(sp))
    fishMats.set(sp, lambert(sp.color, sp.yarn >= 15 ? { emissive: 0x553300 } : {}));
  const m = fishMats.get(sp);
  const s = sp.size;
  const g = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, m);
  body.scale.set(s * 0.42, s * 0.5, s * 1.2);
  const tail = new THREE.Mesh(tailGeo, m);
  tail.scale.set(s * 0.12, s * 0.55, s * 0.7);
  tail.position.z = -s * 1.4;
  const eyeM = lambert(0x111111);
  for (const k of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, eyeM);
    e.scale.setScalar(s * 0.09);
    e.position.set(k * s * 0.33, s * 0.13, s * 0.8);
    g.add(e);
  }
  g.add(body, tail);
  g.userData.tail = tail;
  return g;
}
class Fish {
  constructor(sp, pos, behavior = "wander") {
    this.sp = sp;
    this.mesh = fishMesh(sp);
    scene.add(this.mesh);
    this.pos = pos.clone().setY(FISH_Y);
    this.vel = new V3();
    this.behavior = behavior;
    this.target = pos.clone();
    this.fleeT = 0;
    this.fleeFrom = new V3();
    this.jumpT = -1;
    this.nextJump = rand(2, 12);
    this.caught = false;
    this.phase = rand(0, 10);
    this.retarget = 0;
    this.region = [0, 999];
    this.school = null;
    this.off = new V3();
    this.speedMul = 1;
    fishes.push(this);
  }
  flee(from) {
    this.fleeT = 1.8;
    this.fleeFrom.copy(from);
    if (this.behavior === "bobber") this.behavior = "wander";
  }
  remove() {
    scene.remove(this.mesh);
    const i = fishes.indexOf(this);
    if (i >= 0) fishes.splice(i, 1);
  }
}
function clearFish() {
  for (const f of [...fishes]) f.remove();
  schools.length = 0;
}
function spawnWanderers(n, minD, maxD) {
  for (let i = 0; i < n; i++) {
    const f = new Fish(pickSpecies(), randomLakePoint(minD, maxD));
    f.region = [minD, maxD];
  }
}
function spawnSchool(minD, maxD, n = rand(4, 7) | 0) {
  const sp = pickSpecies();
  const s = { center: randomLakePoint(minD, maxD), target: null, t: 0, rip: 0, region: [minD, maxD] };
  s.target = s.center.clone();
  schools.push(s);
  for (let i = 0; i < n; i++) {
    const f = new Fish(sp, s.center.clone().add(new V3(rand(-2, 2), 0, rand(-2, 2))), "school");
    f.school = s;
    f.off.set(rand(-1.8, 1.8), 0, rand(-1.8, 1.8));
    f.nextJump = rand(1, 9);
  }
  return s;
}
function updateSchools(dt) {
  for (let i = schools.length - 1; i >= 0; i--) {
    const s = schools[i];
    const members = fishes.filter((f) => f.school === s && !f.caught);
    if (members.length === 0) {
      schools.splice(i, 1);
      continue;
    }
    s.t += dt;
    const d = s.target.clone().sub(s.center).setY(0);
    if (d.length() < 0.5 || s.t > 12) {
      s.t = 0;
      for (let k = 0; k < 20; k++) {
        const p = s.center.clone().add(new V3(rand(-12, 12), 0, rand(-12, 12)));
        const dd = hdist(p, DOCK_CAM);
        if (inLake(p, 4) && dd >= s.region[0] && dd <= s.region[1]) {
          s.target = p;
          break;
        }
      }
    } else s.center.addScaledVector(d.normalize(), Math.min(0.7 * dt, d.length()));
    s.rip -= dt;
    if (s.rip <= 0) {
      s.rip = rand(1.2, 2.4);
      ripple(s.center.clone().add(new V3(rand(-1.5, 1.5), 0, rand(-1.5, 1.5))), 0.5, 1.1);
    }
  }
}
function updateFish(dt) {
  for (const f of [...fishes]) {
    f.phase += dt * (f.caught ? 22 : 8);
    f.mesh.userData.tail.rotation.y = Math.sin(f.phase) * 0.5;
    if (f.caught) {
      f.mesh.position.copy(f.pos);
      f.mesh.rotation.z = Math.sin(f.phase * 0.6) * 0.7;
      continue;
    }
    f.mesh.rotation.z = 0;
    let tgt;
    let spd = f.sp.speed * f.speedMul;
    if (f.fleeT > 0) {
      f.fleeT -= dt;
      const away = f.pos.clone().sub(f.fleeFrom).setY(0);
      if (away.lengthSq() < 0.01) away.set(rand(-1, 1), 0, rand(-1, 1));
      tgt = f.pos.clone().add(away.normalize().multiplyScalar(6));
      spd *= 2.6;
    } else if (f.behavior === "school" && f.school) {
      const a = f.phase * 0.02;
      tgt = f.school.center.clone().add(f.off.clone().applyAxisAngle(new V3(0, 1, 0), a));
    } else if (f.behavior === "pass") {
      tgt = f.target;
      if (hdist(f.pos, f.target) < 1) {
        f.remove();
        continue;
      }
    } else if (f.behavior === "bobber") {
      tgt = f.target;
      spd *= 0.55;
    } else {
      f.retarget -= dt;
      if (f.retarget <= 0 || hdist(f.pos, f.target) < 1) {
        f.target = randomLakePoint(f.region[0], f.region[1]);
        f.retarget = rand(4, 10);
      }
      tgt = f.target;
      spd *= 0.55;
    }
    const d = tgt.clone().sub(f.pos).setY(0);
    const dist = d.length();
    const desired = dist > 0.001 ? d.multiplyScalar((spd * Math.min(1, dist / 1.2)) / dist) : d;
    if (f.behavior === "pass") desired.x += Math.sin(f.phase * 0.15) * 0.4;
    f.vel.lerp(desired, Math.min(1, dt * 2.5));
    f.pos.addScaledVector(f.vel, dt);
    if (!inLake(f.pos, 1.2) && f.behavior !== "pass") {
      const c = new V3(LAKE.cx - f.pos.x, 0, LAKE.cz - f.pos.z).normalize();
      f.pos.addScaledVector(c, dt * 2);
      f.vel.addScaledVector(c, dt * 4);
    }
    let y = FISH_Y + Math.sin(f.phase * 0.3) * 0.05;
    let pitch = 0;
    if (f.jumpT >= 0) {
      f.jumpT += dt;
      const k = f.jumpT / 0.9;
      y = FISH_Y + 1.45 * Math.sin(Math.PI * Math.min(1, k));
      pitch = Math.cos(Math.PI * Math.min(1, k)) * 1.6;
      if (k >= 1) {
        f.jumpT = -1;
        splashAt(f.pos);
      }
    } else if (f.behavior === "school" || f.behavior === "wander") {
      f.nextJump -= dt;
      if (f.nextJump <= 0) {
        f.nextJump = rand(5, 14);
        f.jumpT = 0;
        ripple(f.pos, 0.6);
      }
    }
    f.pos.y = y;
    f.mesh.position.copy(f.pos);
    if (f.vel.lengthSq() > 0.0004) {
      const v = f.vel.clone().normalize();
      f.mesh.lookAt(f.pos.x + v.x, f.pos.y + pitch, f.pos.z + v.z);
    }
  }
}

// ---------------------------------------------------------------- look (gyro or drag)
const look = { gyro: false, has: false, pending: true, yawOff: 0, yaw: 0, pitch: -0.3, qDev: new THREE.Quaternion(), keys: {} };
const _euler = new THREE.Euler();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const _zee = new V3(0, 0, 1);
const _yAxis = new V3(0, 1, 0);
const _tq = new THREE.Quaternion();
const _yq = new THREE.Quaternion();
function screenAngle() {
  return (screen.orientation && screen.orientation.angle) || window.orientation || 0;
}
function onOrient(e) {
  if (e.alpha == null || e.beta == null) return;
  const D = Math.PI / 180;
  _euler.set(e.beta * D, e.alpha * D, -e.gamma * D, "YXZ");
  look.qDev.setFromEuler(_euler);
  look.qDev.multiply(_q1);
  look.qDev.multiply(_q0.setFromAxisAngle(_zee, -screenAngle() * D));
  if (!look.has) {
    look.has = true;
    look.pending = true;
  }
  if (look.pending && game.mode) recenter(game.mode.homeYaw?.() ?? 0);
}
async function enableGyro() {
  if (look.gyro) return;
  try {
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === "function") {
      const r = await D.requestPermission();
      if (r !== "granted") return;
    }
    window.addEventListener("deviceorientation", onOrient);
    look.gyro = true;
  } catch {
    /* no gyro: drag fallback */
  }
}
function yawOf(q) {
  const f = new V3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
}
function recenter(desiredYaw = 0) {
  look.pending = false;
  if (look.has) look.yawOff = desiredYaw - yawOf(look.qDev);
  else {
    look.yaw = desiredYaw;
    look.pitch = game.mode?.homePitch ?? -0.3;
  }
}
function lookYaw() {
  return yawOf(camera.quaternion);
}
function updateLook(dt) {
  const k = look.keys;
  const ks = 1.4 * dt;
  if (k.ArrowLeft) dragLook(-ks / 0.006, 0);
  if (k.ArrowRight) dragLook(ks / 0.006, 0);
  if (k.ArrowUp) dragLook(0, -ks / 0.005);
  if (k.ArrowDown) dragLook(0, ks / 0.005);
  if (look.has) _tq.copy(_yq.setFromAxisAngle(_yAxis, look.yawOff)).multiply(look.qDev);
  else _tq.setFromEuler(_euler.set(look.pitch, look.yaw, 0, "YXZ"));
  camera.quaternion.slerp(_tq, 1 - Math.exp(-dt * 22));
}
function dragLook(dx, dy) {
  if (look.has) look.yawOff -= dx * 0.006;
  else {
    look.yaw -= dx * 0.006;
    look.pitch = clamp(look.pitch - dy * 0.005, -1.35, 0.7);
  }
}
function aimPoint() {
  const dir = new V3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (dir.y > -0.012) return null;
  const t = (WATER_Y - camera.position.y) / dir.y;
  return camera.position.clone().addScaledVector(dir, t);
}
function showAim(ap, ok, radius) {
  const cross = $("#cross");
  cross.classList.toggle("ok", !!ap && ok);
  cross.classList.toggle("bad", !ok);
  if (ap && radius > 0) {
    reticle.visible = true;
    reticle.position.set(ap.x, WATER_Y + 0.08, ap.z);
    reticle.scale.setScalar(radius);
    reticle.material.color.set(ok ? 0x5cff8a : 0xff6b6b);
  } else reticle.visible = false;
}

// ---------------------------------------------------------------- rhythm lane
const Rhythm = {
  active: false,
  notes: [],
  t0: 0,
  fall: 1.4,
  cb: {},
  endless: null,
  summary: null,
  start(notes, cb = {}, endless = null) {
    const lead = 1.5;
    this.notes = notes.map((n) => ({ ...n, t: n.t + lead, j: null, jt: 0 }));
    this.t0 = now();
    this.cb = cb;
    this.endless = endless;
    if (endless) {
      this.nextT = 1.2;
      this.lane = 0;
    }
    this.summary = { hits: 0, perfect: 0, miss: 0, dts: [], total: notes.length };
    this.active = true;
  },
  stop() {
    this.active = false;
    this.notes = [];
  },
  time() {
    return (now() - this.t0) / 1000;
  },
  judge(n, kind, dt) {
    n.j = kind;
    n.jt = this.time();
    const s = this.summary;
    const ms = st(game.modeId);
    ms.notes++;
    if (kind === "miss") s.miss++;
    else {
      s.hits++;
      ms.hits++;
      if (kind === "perfect") s.perfect++;
      s.dts.push(dt);
    }
    Sound.tap(kind);
    popLane(n.lane, kind);
    this.cb.onJudge?.({ kind, lane: n.lane, dt, summary: s });
  },
  tap(lane, tms) {
    if (!this.active) return;
    const t = (tms - this.t0) / 1000;
    const w = W() / 1000;
    let best = null;
    let bd = 1e9;
    for (const n of this.notes) {
      if (n.j || n.lane !== lane) continue;
      const d = Math.abs(t - n.t);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    if (best && bd <= w) this.judge(best, bd <= w * 0.4 ? "perfect" : "good", bd * 1000);
    else {
      Sound.tap("stray");
      popLane(lane, "stray");
      this.cb.onJudge?.({ kind: "stray", lane });
    }
  },
  update() {
    if (!this.active) return;
    const t = this.time();
    const w = W() / 1000;
    if (this.endless) {
      while (this.nextT < t + this.fall + 0.3) {
        this.notes.push({ t: this.nextT, lane: this.lane, j: null, jt: 0 });
        this.lane ^= 1;
        this.nextT += this.endless.interval;
      }
      this.notes = this.notes.filter((n) => !n.j || t - n.jt < 0.5);
    }
    for (const n of this.notes) {
      if (!n.j && t > n.t + w) {
        this.judge(n, "miss", null);
        if (!this.active) return;
      }
    }
    if (!this.endless && this.notes.every((n) => n.j)) {
      this.active = false;
      this.cb.onEnd?.(this.summary);
    }
  },
};
function pattern(n, interval, doubleEvery = 0) {
  const out = [];
  let lane = Math.random() < 0.5 ? 0 : 1;
  let t = 0;
  for (let i = 0; i < n; i++) {
    if (doubleEvery && i > 0 && i % doubleEvery === doubleEvery - 1) {
      out.push({ t, lane: 0, dbl: true }, { t, lane: 1, dbl: true });
      t += interval * 1.4;
    } else {
      out.push({ t, lane });
      lane ^= 1;
      t += interval;
    }
  }
  return out;
}

// lane canvas
const lanesCanvas = $("#lanes");
const lx = lanesCanvas.getContext("2d");
const LANE_COLORS = ["#4da3ff", "#ff9f43"];
const laneFlash = [0, 0];
const lanePops = [];
let centerPop = null;
function popLane(lane, kind) {
  const txt = { perfect: "PERFECT", good: "GOOD", miss: "MISS", stray: "·" }[kind];
  const col = { perfect: "#5cff8a", good: "#ffe066", miss: "#ff6b6b", stray: "#8899aa" }[kind];
  lanePops.push({ lane, txt, col, t: now() });
}
function popCenter(txt, col = "#fff") {
  centerPop = { txt, col, t: now() };
}
function roundRect(x, y, w, h, r) {
  lx.beginPath();
  lx.moveTo(x + r, y);
  lx.arcTo(x + w, y, x + w, y + h, r);
  lx.arcTo(x + w, y + h, x, y + h, r);
  lx.arcTo(x, y + h, x, y, r);
  lx.arcTo(x, y, x + w, y, r);
  lx.closePath();
}
function drawLanes() {
  const dpr = Math.min(devicePixelRatio, 2);
  const cw = lanesCanvas.clientWidth;
  const ch = lanesCanvas.clientHeight;
  if (lanesCanvas.width !== Math.round(cw * dpr) || lanesCanvas.height !== Math.round(ch * dpr)) {
    lanesCanvas.width = Math.round(cw * dpr);
    lanesCanvas.height = Math.round(ch * dpr);
  }
  lx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lx.clearRect(0, 0, cw, ch);
  const lw = cw / 2;
  const hitY = ch - 12;
  const tn = now();
  for (let lane = 0; lane < 2; lane++) {
    const x0 = lane * lw;
    const fl = Math.max(0, 1 - (tn - laneFlash[lane]) / 180);
    lx.fillStyle = LANE_COLORS[lane];
    lx.globalAlpha = 0.08 + fl * 0.25;
    lx.fillRect(x0 + 6, 0, lw - 12, ch);
    lx.globalAlpha = 0.9;
    lx.fillRect(x0 + 10, hitY - 2, lw - 20, 4);
    lx.globalAlpha = 1;
  }
  const font = (px, w = 800) => `${w} ${px}px system-ui, sans-serif`;
  lx.textAlign = "center";
  lx.textBaseline = "middle";
  if (Rhythm.active) {
    const t = Rhythm.time();
    const travel = hitY - 4;
    for (const n of Rhythm.notes) {
      const y = hitY - ((n.t - t) / Rhythm.fall) * travel;
      if (y < -20 || y > ch + 20) continue;
      const x0 = n.lane * lw;
      let alpha = 1;
      if (n.j && n.j !== "miss") alpha = Math.max(0, 1 - (t - n.jt) / 0.25);
      if (n.j === "miss") alpha = 0.35;
      if (alpha <= 0) continue;
      lx.globalAlpha = alpha;
      lx.fillStyle = n.j === "miss" ? "#667" : LANE_COLORS[n.lane];
      const nw = lw * 0.56;
      const hh = n.j && n.j !== "miss" ? 22 : 16;
      roundRect(x0 + (lw - nw) / 2, y - hh / 2, nw, hh, 8);
      lx.fill();
      lx.strokeStyle = "#fff";
      lx.lineWidth = 2;
      lx.stroke();
      if (n.dbl && n.lane === 0 && !n.j) {
        lx.fillStyle = "#fff";
        lx.fillRect(lw / 2 + nw / 2, y - 2, lw - nw, 4);
        lx.font = font(11);
        lx.fillText("TOGETHER", lw, y - 12);
      }
    }
    lx.globalAlpha = 1;
  } else if (game.mode) {
    const prompt = game.prompt();
    for (let lane = 0; lane < 2; lane++) {
      const x = lane * lw + lw / 2;
      const ps = game.pendingSwipe;
      let txt = prompt?.[lane] || "";
      let col = "rgba(255,255,255,.55)";
      if (ps && txt) {
        if (ps.lane === lane) {
          txt = "✓ waiting…";
          col = LANE_COLORS[lane];
        } else {
          txt = "NOW! " + txt;
          col = Math.floor(tn / 150) % 2 ? "#fff" : LANE_COLORS[lane];
        }
      }
      lx.fillStyle = col;
      lx.font = font(Math.min(22, lw / 7));
      lx.fillText(txt, x, ch * 0.45);
    }
  }
  for (let i = lanePops.length - 1; i >= 0; i--) {
    const p = lanePops[i];
    const age = (tn - p.t) / 1000;
    if (age > 0.7) {
      lanePops.splice(i, 1);
      continue;
    }
    lx.globalAlpha = 1 - age / 0.7;
    lx.fillStyle = p.col;
    lx.font = font(16);
    lx.fillText(p.txt, p.lane * lw + lw / 2, hitY - 28 - age * 40);
  }
  lx.globalAlpha = 1;
  if (centerPop) {
    const age = (tn - centerPop.t) / 1000;
    if (age > 1.6) centerPop = null;
    else {
      lx.globalAlpha = Math.min(1, 2 * (1.6 - age));
      lx.fillStyle = "rgba(0,0,0,.55)";
      roundRect(cw / 2 - 95, 8, 190, 34, 10);
      lx.fill();
      lx.fillStyle = centerPop.col;
      lx.font = font(18);
      lx.fillText(centerPop.txt, cw / 2, 25);
      lx.globalAlpha = 1;
    }
  }
}

// ---------------------------------------------------------------- shared helpers for modes
function msg(text) {
  $("#msg").textContent = text;
}
function syncColor(q) {
  return q > 0.75 ? "#5cff8a" : q > 0.4 ? "#ffe066" : "#ff6b6b";
}
function rhythmLine(s) {
  return s ? ` · rhythm ${s.hits}/${s.hits + s.miss}` : "";
}
function gainFish(sp, detail = "") {
  game.yarn += sp.yarn;
  const ms = st(game.modeId);
  ms.catches++;
  ms.yarn += sp.yarn;
  $("#yarn").textContent = "🧶 " + game.yarn;
  Sound.catch();
  msg(`Caught a ${sp.name}! +${sp.yarn} 🧶${detail}`);
  if (Math.random() < 0.45) {
    say("fish", "caught", { force: true, name: sp.name });
    sayLater(2600, "gull", sp.yarn >= 15 ? "catchBig" : sp.yarn >= 5 ? "catchMid" : "catchSmall");
  } else say("gull", sp.yarn >= 15 ? "catchBig" : sp.yarn >= 5 ? "catchMid" : "catchSmall", { force: true });
}
function fail(text, gullKey, fishName = null) {
  Sound.fail();
  msg(text);
  if (fishName) {
    say("fish", "escape", { force: true, name: fishName });
    if (gullKey) sayLater(2300, "gull", gullKey);
  } else if (gullKey) say("gull", gullKey, { force: true });
}
// Throw for cast net and rod: distance from swipe speed, scatter from sync.
function computeThrow(ap, q, speed, minCap, maxCap, maxErr) {
  const cam = camera.position;
  const dir = new V3(ap.x - cam.x, 0, ap.z - cam.z);
  const want = dir.length();
  dir.normalize();
  const capacity = minCap + (maxCap - minCap) * clamp(speed / 2.2, 0, 1);
  const dist = Math.min(want, capacity);
  const land = new V3(cam.x + dir.x * dist, WATER_Y, cam.z + dir.z * dist);
  const e = (1 - q) * maxErr * rand(0.4, 1);
  const a = rand(0, Math.PI * 2);
  land.x += Math.cos(a) * e;
  land.z += Math.sin(a) * e;
  return { land, short: capacity < want - 1.5 };
}

// Hand net: dip with a synced swipe, lift with the rhythm. Used from the dock and from the boat.
function makeHandNet() {
  const g = new THREE.Group();
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 20).rotateX(Math.PI / 2), lambert(0x444444));
  const bag = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.55, 12, 1, true).rotateX(Math.PI),
    new THREE.MeshLambertMaterial({ color: 0xeeeeee, wireframe: true }),
  );
  bag.position.y = -0.27;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 2.2, 6), lambert(0xa47148));
  handle.rotation.x = Math.PI / 2 - 0.55;
  handle.position.set(0, Math.sin(0.55) * 1.1, 0.42 + Math.cos(0.55) * 1.1);
  g.add(hoop, bag, handle);
  return g;
}
class NetDip {
  constructor(reach) {
    this.reach = reach;
    this.phase = "aim";
    this.net = makeHandNet();
    scene.add(this.net);
    this.p = new V3();
    this.from = new V3();
    this.to = new V3();
    this.rest = new V3();
    this.t = 0;
    this.fish = null;
    this.carry = null;
    this.progress = 0;
    this.restPos();
    this.p.copy(this.rest);
  }
  dispose() {
    scene.remove(this.net);
  }
  restPos() {
    this.rest.set(0.8, -0.95, -1.7);
    camera.localToWorld(this.rest);
  }
  aim() {
    const ap = aimPoint();
    const d = ap ? hdist(ap, camera.position) : 0;
    return { ap, ok: !!ap && inLake(ap, 0.3) && d <= this.reach && d >= 0.5 };
  }
  onSync(dt, q) {
    if (this.phase !== "aim") return;
    const ms = st(game.modeId);
    ms.tries++;
    const a = this.aim();
    popCenter(`Δ ${Math.round(dt)} ms`, syncColor(q));
    if (!a.ok) {
      if (a.ap && !inLake(a.ap, 0.3)) fail("That's land. Aim at the water!", "shore");
      else fail(`Too far — the net only reaches ~${this.reach} m.`, "tooFar");
      return;
    }
    this.q = q;
    this.dt = dt;
    this.catchR = 0.3 + 0.65 * q;
    this.to.copy(a.ap).setY(WATER_Y - 0.25);
    this.from.copy(this.p);
    this.phase = "dip";
    this.t = 0;
    Sound.whoosh();
  }
  resolve() {
    splashAt(this.to, true);
    const cands = fishes
      .filter((f) => !f.caught && f.jumpT < 0 && hdist(f.pos, this.to) < this.catchR)
      .sort((a, b) => hdist(a.pos, this.to) - hdist(b.pos, this.to));
    if (!cands.length) {
      for (const f of fishes) if (!f.caught && hdist(f.pos, this.to) < 4) f.flee(this.to);
      fail(`Missed! (sync Δ ${Math.round(this.dt)} ms, net ⌀ ${(this.catchR * 2).toFixed(1)} m) — lead the fish.`, "missDip");
      this.goBack();
      return;
    }
    const f = cands[0];
    f.caught = true;
    this.fish = f;
    this.grip = 2 + (this.q > 0.75 ? 1 : 0);
    this.progress = 0;
    this.phase = "lift";
    msg(`${f.sp.name} in the net! Tap the beat to lift it out. (${this.grip} slips allowed)`);
    const n = Math.max(4, Math.round(f.sp.notes * 0.75));
    Rhythm.start(pattern(n, f.sp.tempo * 1.05), {
      onJudge: (j) => {
        if (j.kind === "miss") {
          this.grip--;
          splashAt(this.fish.pos);
          if (this.grip <= 0) {
            Rhythm.stop();
            this.escape(j.summary);
          } else msg(`Careful! ${this.grip} slip${this.grip > 1 ? "s" : ""} left.`);
        } else if (j.kind !== "stray") this.progress = j.summary.hits / j.summary.total;
      },
      onEnd: (s) => {
        this.carry = this.fish;
        this.fish = null;
        gainFish(this.carry.sp, ` · swipe Δ ${Math.round(this.dt)} ms${rhythmLine(s)}`);
        this.goBack();
      },
    });
  }
  escape(s) {
    const f = this.fish;
    this.fish = null;
    f.caught = false;
    f.pos.copy(this.p).setY(FISH_Y);
    f.flee(camera.position);
    splashAt(f.pos, true);
    fail(`The ${f.sp.name} wriggled free!${rhythmLine(s)}`, "escape", f.sp.name);
    this.goBack();
  }
  goBack() {
    this.phase = "back";
    this.t = 0;
    this.from.copy(this.p);
  }
  busy() {
    return this.phase !== "aim";
  }
  update(dt) {
    this.restPos();
    if (this.phase === "aim") {
      this.p.lerp(this.rest, 1 - Math.exp(-dt * 14));
      const a = this.aim();
      showAim(a.ap, a.ok, a.ok ? 0.8 : 0.4);
    } else {
      showAim(null, false, 0);
      $("#cross").classList.remove("bad");
    }
    if (this.phase === "dip") {
      this.t += dt / 0.3;
      const k = ease(Math.min(1, this.t));
      this.p.lerpVectors(this.from, this.to, k);
      this.p.y += Math.sin(Math.PI * k) * 0.35;
      if (this.t >= 1) this.resolve();
    } else if (this.phase === "lift") {
      this.p.copy(this.to);
      this.p.y = WATER_Y - 0.25 + this.progress * 0.75;
      if (this.fish) this.fish.pos.set(this.p.x + rand(-0.04, 0.04), this.p.y - 0.12, this.p.z + rand(-0.04, 0.04));
    } else if (this.phase === "back") {
      this.t += dt / 0.45;
      this.p.lerpVectors(this.from, this.rest, ease(Math.min(1, this.t)));
      if (this.carry) this.carry.pos.copy(this.p).y -= 0.1;
      if (this.t >= 1) {
        this.carry?.remove();
        this.carry = null;
        this.phase = "aim";
      }
    }
    this.net.position.copy(this.p);
    this.net.rotation.set(0, Math.atan2(camera.position.x - this.p.x, camera.position.z - this.p.z), 0);
  }
}

// ---------------------------------------------------------------- modes
const modes = {};

modes.handnet = {
  homePitch: -0.55,
  enter() {
    camera.position.copy(DOCK_CAM);
    spawnWanderers(5, 12, 45);
    this.net = new NetDip(4.2);
    this.spawnT = 1;
  },
  exit() {
    this.net.dispose();
  },
  wantSwipe() {
    return this.net.busy() ? null : "down";
  },
  prompt() {
    return ["SWIPE ↓", "SWIPE ↓"];
  },
  intro: "Follow a fish swimming past the dock. When it's in the green ring, BOTH swipe ↓ together.",
  onSync(dt, q) {
    this.net.onSync(dt, q);
  },
  update(dt) {
    this.spawnT -= dt;
    const passers = fishes.filter((f) => f.behavior === "pass").length;
    if (this.spawnT <= 0 && passers < 3) {
      this.spawnT = rand(2, 4.5);
      const side = Math.random() < 0.5 ? -1 : 1;
      const z = rand(-7.5, -4.5);
      const f = new Fish(pickSpecies(), new V3(side * 13, FISH_Y, z + rand(-1, 1)), "pass");
      f.target = new V3(-side * 13, FISH_Y, z + rand(-2, 2));
      f.speedMul = rand(0.5, 0.85);
    }
    this.net.update(dt);
  },
};

modes.castnet = {
  homePitch: -0.12,
  enter() {
    camera.position.copy(DOCK_CAM);
    for (let i = 0; i < 3; i++) spawnSchool(10, 38);
    spawnWanderers(3, 8, 40);
    const g = new THREE.Group();
    const pts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pts.push(new V3(), new V3(Math.cos(a), 0, Math.sin(a)));
    }
    for (const r of [0.35, 0.7, 1]) {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const b = ((i + 1) / 24) * Math.PI * 2;
        pts.push(new V3(Math.cos(a) * r, 0, Math.sin(a) * r), new V3(Math.cos(b) * r, 0, Math.sin(b) * r));
      }
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf5f0e0 })));
    const wM = lambert(0x555555);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), wM);
      w.position.set(Math.cos(a), 0, Math.sin(a));
      g.add(w);
    }
    g.visible = false;
    scene.add(g);
    this.netObj = g;
    this.R = 2.8;
    this.phase = "aim";
    this.caught = [];
  },
  exit() {
    scene.remove(this.netObj);
  },
  wantSwipe() {
    return this.phase === "aim" ? "up" : null;
  },
  prompt() {
    return this.phase === "aim" ? ["SWIPE ↑", "SWIPE ↑"] : null;
  },
  intro: "Aim at splashing fish far out. BOTH swipe ↑ together — faster swipes throw farther.",
  aim() {
    const ap = aimPoint();
    const d = ap ? hdist(ap, camera.position) : 0;
    return { ap, ok: !!ap && inLake(ap, 0.5) && d >= 4 && d <= 42 };
  },
  onSync(dt, q, speed) {
    const ms = st("castnet");
    ms.tries++;
    popCenter(`Δ ${Math.round(dt)} ms`, syncColor(q));
    const a = this.aim();
    if (!a.ok) {
      fail(a.ap && !inLake(a.ap, 0.5) ? "That's land. Aim at the water!" : "Aim further out (4–42 m).", a.ap ? "shore" : "tooFar");
      return;
    }
    const th = computeThrow(a.ap, q, speed, 9, 42, 6);
    this.land = th.land;
    this.short = th.short;
    this.dt = dt;
    this.from = camera.position.clone().add(new V3(0, -0.3, 0));
    this.phase = "flight";
    this.t = 0;
    this.netObj.visible = true;
    Sound.whoosh();
  },
  landNet() {
    const p = this.land;
    if (!inLake(p, 0.3)) {
      fail("The net landed in the reeds!", "shore");
      this.startBack();
      return;
    }
    splashAt(p, true);
    this.caught = fishes.filter((f) => !f.caught && f.jumpT < 0 && hdist(f.pos, p) < this.R).slice(0, 8);
    const pre = this.short ? "Too weak — swipe faster! " : "";
    if (!this.caught.length) {
      for (const f of fishes) if (hdist(f.pos, p) < 7) f.flee(p);
      fail(`${pre}Empty net. (sync Δ ${Math.round(this.dt)} ms)`, this.short ? "short" : "missDip");
      this.startBack();
      return;
    }
    for (const f of this.caught) {
      f.caught = true;
      f.netOff = new V3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6));
    }
    this.phase = "haul";
    this.progress = 0;
    this.haulFrom = p.clone();
    msg(`${pre}${this.caught.length} fish in the net! Tap the beat to haul — every miss lets one go.`);
    Rhythm.start(pattern(Math.min(16, 6 + 2 * this.caught.length), 0.42, 4), {
      onJudge: (j) => {
        if (j.kind === "miss" && this.caught.length) {
          const f = this.caught.splice(Math.floor(Math.random() * this.caught.length), 1)[0];
          f.caught = false;
          f.flee(camera.position);
          splashAt(f.pos);
          if (Math.random() < 0.35) say("fish", "escape", { name: f.sp.name });
          if (!this.caught.length) {
            Rhythm.stop();
            fail(`They all escaped!${rhythmLine(j.summary)}`, "escape");
            this.startBack();
          }
        } else if (j.kind !== "stray" && j.kind !== "miss") this.progress = (j.summary.hits + j.summary.miss) / j.summary.total;
      },
      onEnd: (s) => {
        const total = this.caught.reduce((a, f) => a + f.sp.yarn, 0);
        const best = this.caught.reduce((a, f) => (f.sp.yarn > a.yarn ? f.sp : a), this.caught[0].sp);
        for (const f of this.caught) {
          game.yarn += f.sp.yarn;
          st("castnet").catches++;
          st("castnet").yarn += f.sp.yarn;
        }
        game.yarn -= best.yarn; // gainFish adds the best one again for the comment
        st("castnet").catches--;
        st("castnet").yarn -= best.yarn;
        gainFish(best, ` +${total - best.yarn} more · ${this.caught.length} fish · swipe Δ ${Math.round(this.dt)} ms${rhythmLine(s)}`);
        this.startBack(true);
      },
    });
  },
  startBack(keep = false) {
    this.phase = "back";
    this.t = 0;
    this.backFrom = this.netObj.position.clone();
    this.keep = keep;
  },
  update(dt) {
    if (fishes.filter((f) => f.school && !f.caught).length < 10 && schools.length < 3) spawnSchool(14, 38);
    const nearDock = camera.position.clone().add(new V3(0, 0, -2)).setY(WATER_Y - 0.15);
    if (this.phase === "aim") {
      const a = this.aim();
      showAim(a.ap, a.ok, a.ok ? this.R : 0.5);
    } else showAim(null, true, 0);
    if (this.phase === "flight") {
      this.t += dt / 0.9;
      const k = Math.min(1, this.t);
      const p = new V3().lerpVectors(this.from, this.land, k);
      p.y = this.from.y * (1 - k) + WATER_Y * k + Math.sin(Math.PI * k) * (2 + hdist(this.from, this.land) * 0.18);
      this.netObj.position.copy(p);
      this.netObj.scale.setScalar(this.R * (0.15 + 0.85 * k));
      this.netObj.rotation.y += dt * 6;
      if (this.t >= 1) this.landNet();
    } else if (this.phase === "haul") {
      const p = new V3().lerpVectors(this.haulFrom, nearDock, this.progress * 0.85);
      p.y = WATER_Y - 0.15;
      this.netObj.position.lerp(p, 1 - Math.exp(-dt * 4));
      this.netObj.scale.setScalar(this.R * (1 - this.progress * 0.6));
      for (const f of this.caught) f.pos.copy(this.netObj.position).add(f.netOff.clone().multiplyScalar(1 - this.progress * 0.6));
    } else if (this.phase === "back") {
      this.t += dt / 0.8;
      const k = Math.min(1, this.t);
      this.netObj.position.lerpVectors(this.backFrom, camera.position.clone().add(new V3(0, -0.5, 0)), ease(k));
      this.netObj.scale.setScalar(Math.max(0.1, this.netObj.scale.x * (1 - dt * 2)));
      if (this.keep) for (const f of this.caught) f.pos.copy(this.netObj.position);
      if (k >= 1) {
        if (this.keep) for (const f of this.caught) f.remove();
        this.caught = [];
        this.netObj.visible = false;
        this.phase = "aim";
      }
    }
  },
};

modes.rod = {
  homePitch: -0.16,
  enter() {
    camera.position.copy(DOCK_CAM);
    spawnWanderers(13, 5, 28);
    spawnWanderers(4, 28, 60);
    const rod = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.028, 1.7, 6), lambert(0x3b2a1a));
    stick.position.y = 0.85;
    const tip = new THREE.Object3D();
    tip.position.y = 1.7;
    rod.add(stick, tip);
    rod.position.set(0.32, -0.55, -0.45);
    rod.rotation.set(-1.05, 0, -0.12);
    camera.add(rod);
    this.rod = rod;
    this.tip = tip;
    this.bobber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lambert(0xe23b3b));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.04, 10), lambert(0xffffff));
    this.bobber.add(band);
    this.bobber.visible = false;
    scene.add(this.bobber);
    this.lineGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    this.line = new THREE.Line(this.lineGeo, new THREE.LineBasicMaterial({ color: 0x222222 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    scene.add(this.line);
    this.phase = "aim";
    this.taps = [null, null];
    $("#tension").classList.add("hidden");
  },
  exit() {
    camera.remove(this.rod);
    scene.remove(this.bobber, this.line);
    $("#tension").classList.add("hidden");
  },
  wantSwipe() {
    return this.phase === "aim" || this.phase === "wait" ? "up" : null;
  },
  prompt() {
    if (this.phase === "aim") return ["SWIPE ↑", "SWIPE ↑"];
    if (this.phase === "wait" || this.phase === "nibble") return ["wait…", "wait…"];
    if (this.phase === "bite") return ["TAP!", "TAP!"];
    return null;
  },
  intro: "BOTH swipe ↑ to cast near fish. Wait for the bite, then BOTH tap at once to strike.",
  aim() {
    const ap = aimPoint();
    const d = ap ? hdist(ap, camera.position) : 0;
    return { ap, ok: !!ap && inLake(ap, 0.5) && d >= 3 && d <= 30 };
  },
  onSync(dt, q, speed) {
    st("rod").tries++;
    popCenter(`Δ ${Math.round(dt)} ms`, syncColor(q));
    const a = this.aim();
    if (!a.ok) {
      fail(a.ap && !inLake(a.ap, 0.5) ? "That's land. Aim at the water!" : "Aim at the water (3–30 m).", a.ap ? "shore" : "tooFar");
      return;
    }
    this.releaseFish();
    const th = computeThrow(a.ap, q, speed, 7, 30, 4);
    this.land = th.land;
    this.short = th.short;
    this.dt = dt;
    this.from = this.tipPos();
    this.phase = "flight";
    this.t = 0;
    this.bobber.visible = true;
    this.line.visible = true;
    Sound.whoosh();
  },
  tipPos() {
    return this.tip.getWorldPosition(new V3());
  },
  releaseFish() {
    if (this.fish && !this.fish.caught) this.fish.behavior = "wander";
    this.fish = null;
  },
  onTap(lane, t) {
    if (this.phase === "nibble") {
      st("rod").tries++;
      this.fish?.flee(this.land);
      this.releaseFish();
      fail("Too early — you spooked it!", "early");
      this.startBack();
    } else if (this.phase === "bite") {
      this.taps[lane] = t;
      if (this.taps[0] !== null && this.taps[1] !== null) {
        const dt = Math.abs(this.taps[0] - this.taps[1]);
        const q = syncQ(dt);
        st("rod").sync.push(dt);
        popCenter(`strike Δ ${Math.round(dt)} ms`, syncColor(q));
        if (dt > W() * 2.5) {
          this.fish?.flee(this.land);
          fail(`Strike out of sync (Δ ${Math.round(dt)} ms) — it spat the hook.`, "fizzle", this.fish?.sp.name);
          this.releaseFish();
          this.startBack();
        } else this.startFight();
      }
    }
  },
  startFight() {
    const f = this.fish;
    f.caught = true;
    this.phase = "fight";
    this.tension = 0;
    this.progress = 0;
    this.hookFrom = this.land.clone();
    $("#tension").classList.remove("hidden");
    msg(`${f.sp.name} on the line! Tap the beat — misses raise the tension.`);
    Rhythm.start(pattern(f.sp.notes + 2, f.sp.tempo), {
      onJudge: (j) => {
        if (j.kind === "miss") this.tension += 0.34;
        else if (j.kind === "stray") this.tension += 0.12;
        else {
          this.tension = Math.max(0, this.tension - 0.1);
          this.progress = j.summary.hits / j.summary.total;
        }
        if (this.tension >= 1) {
          Rhythm.stop();
          Sound.snap();
          f.caught = false;
          f.flee(camera.position);
          this.releaseFish();
          fail(`SNAP! The line broke.${rhythmLine(j.summary)}`, "snap", f.sp.name);
          this.startBack();
        }
      },
      onEnd: (s) => {
        this.carry = f;
        this.fish = null;
        gainFish(f.sp, ` · cast Δ ${Math.round(this.dt)} ms${rhythmLine(s)}`);
        this.startBack();
      },
    });
  },
  startBack() {
    this.phase = "back";
    this.t = 0;
    this.backFrom = this.bobber.position.clone();
    $("#tension").classList.add("hidden");
  },
  update(dt) {
    const tip = this.tipPos();
    if (this.phase === "aim") {
      const a = this.aim();
      showAim(a.ap, a.ok, a.ok ? 1.2 : 0.4);
    } else showAim(null, true, 0);
    if (this.phase === "flight") {
      this.t += dt / 0.8;
      const k = Math.min(1, this.t);
      const p = new V3().lerpVectors(this.from, this.land, k);
      p.y = this.from.y * (1 - k) + WATER_Y * k + Math.sin(Math.PI * k) * (1.5 + hdist(this.from, this.land) * 0.15);
      this.bobber.position.copy(p);
      if (this.t >= 1) {
        if (!inLake(this.land, 0.3)) {
          fail("The bobber is stuck in the reeds!", "shore");
          this.startBack();
        } else {
          ripple(this.land, 0.5);
          Sound.plop();
          this.phase = "wait";
          this.waitT = 0;
          if (this.short) msg("Short cast — swipe faster to throw farther. Waiting for a bite…");
          else msg("Waiting for a bite… don't tap yet!");
          const cand = fishes
            .filter((f) => !f.caught && f.behavior === "wander" && hdist(f.pos, this.land) < 10)
            .sort((a, b) => hdist(a.pos, this.land) - hdist(b.pos, this.land))[0];
          if (cand) {
            cand.behavior = "bobber";
            cand.target = this.land.clone();
            this.fish = cand;
          }
        }
      }
    } else if (this.phase === "wait") {
      this.waitT += dt;
      const bob = Math.sin(now() / 300) * 0.02;
      this.bobber.position.set(this.land.x, WATER_Y + bob, this.land.z);
      if (this.fish && hdist(this.fish.pos, this.land) < 0.8) {
        this.phase = "nibble";
        this.nibbles = 1 + Math.floor(Math.random() * 3);
        this.nibT = rand(0.6, 1.4);
        if (Math.random() < 0.3) say("fish", "bait", { force: true, name: this.fish.sp.name });
      } else if (!this.fish && this.waitT > 4.5 && this.waitT - dt <= 4.5) {
        msg("Nothing here. Cast again near jumping fish!");
        say("gull", "noBite");
      }
    } else if (this.phase === "nibble") {
      this.nibT -= dt;
      this.dip = Math.max(0, (this.dip || 0) - dt * 3);
      this.bobber.position.set(this.land.x, WATER_Y - this.dip * 0.12, this.land.z);
      if (this.nibT <= 0) {
        this.nibbles--;
        if (this.nibbles > 0) {
          this.nibT = rand(0.7, 1.6);
          this.dip = 1;
          Sound.plop();
          ripple(this.land, 0.3, 0.6);
        } else {
          this.phase = "bite";
          this.biteT = 0;
          this.taps = [null, null];
          Sound.bite();
          splashAt(this.land);
          msg("BITE! BOTH TAP NOW!");
        }
      }
    } else if (this.phase === "bite") {
      this.biteT += dt;
      this.bobber.position.set(this.land.x, WATER_Y - 0.25, this.land.z);
      if (this.biteT > 0.8 + W() / 1000) {
        st("rod").tries++;
        this.fish?.flee(this.land);
        this.releaseFish();
        fail(this.taps[0] !== null || this.taps[1] !== null ? "Only one paw struck — too slow together!" : "Too slow — it stole the bait!", "stolen");
        this.startBack();
      }
    } else if (this.phase === "fight") {
      const target = camera.position.clone().add(new V3(0, 0, -1.6));
      const p = new V3().lerpVectors(this.hookFrom, target, this.progress * 0.9);
      p.x += Math.sin(now() / 140) * 0.35 * (1 - this.progress);
      p.y = WATER_Y - 0.12;
      if (this.fish) this.fish.pos.copy(p);
      this.bobber.position.copy(p).y += 0.1;
      $("#tension div").style.height = clamp(this.tension, 0, 1) * 100 + "%";
      this.tension = Math.max(0, this.tension - dt * 0.03);
    } else if (this.phase === "back") {
      this.t += dt / 0.5;
      const k = Math.min(1, this.t);
      this.bobber.position.lerpVectors(this.backFrom, tip, ease(k));
      if (this.carry) this.carry.pos.copy(this.bobber.position).y -= 0.15;
      if (k >= 1) {
        this.carry?.remove();
        this.carry = null;
        this.bobber.visible = false;
        this.line.visible = false;
        this.phase = "aim";
      }
    }
    const arr = this.lineGeo.attributes.position.array;
    arr[0] = tip.x;
    arr[1] = tip.y;
    arr[2] = tip.z;
    arr[3] = this.bobber.position.x;
    arr[4] = this.bobber.position.y + 0.08;
    arr[5] = this.bobber.position.z;
    this.lineGeo.attributes.position.needsUpdate = true;
  },
};

modes.boat = {
  homePitch: -0.22,
  enter() {
    this.pos = new V3(0, 0, -8);
    this.heading = 0;
    this.speed = 0;
    this.rowing = false;
    this.missStreak = 0;
    this.oar = [0, 0];
    const boat = new THREE.Group();
    const wood = lambert(0x8a5a35);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 3.4), wood);
    hull.position.y = 0.1;
    const inner = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 3.1), lambert(0x5e3b22));
    inner.position.y = 0.34;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.1, 4).rotateX(-Math.PI / 2).rotateZ(Math.PI / 4), wood);
    bow.scale.set(1, 0.45, 1);
    bow.position.set(0, 0.1, -2.2);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.35), lambert(0xb07a4a));
    bench.position.set(0, 0.45, -0.6);
    boat.add(hull, inner, bow, bench);
    this.oars = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.72, 0.45, 0.1);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 5), lambert(0xc49a6c));
      shaft.rotation.z = (s * Math.PI) / 2.6;
      shaft.position.set(s * 0.95, -0.35, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.2), lambert(s < 0 ? 0x4da3ff : 0xff9f43));
      blade.position.set(s * 1.95, -0.75, 0);
      blade.rotation.z = (s * Math.PI) / 2.6;
      pivot.add(shaft, blade);
      boat.add(pivot);
      return pivot;
    });
    scene.add(boat);
    this.boat = boat;
    for (let i = 0; i < 4; i++) spawnSchool(15, 90);
    spawnWanderers(6, 10, 90);
    this.net = new NetDip(3.4);
    this.placeCam();
  },
  exit() {
    scene.remove(this.boat);
    this.net.dispose();
  },
  homeYaw() {
    return this.heading;
  },
  wantSwipe() {
    return this.net.busy() ? null : "down";
  },
  prompt() {
    return this.net.busy() ? null : ["TAP to row · SWIPE ↓ net", "TAP to row · SWIPE ↓ net"];
  },
  intro: "Look where you want to go. Hands tap alternately on the beat to row. Near a school: BOTH swipe ↓ to net.",
  placeCam() {
    const off = new V3(0, 1.15, 0.7).applyAxisAngle(_yAxis, this.heading);
    camera.position.copy(this.pos).add(off);
    camera.position.y += Math.sin(now() / 700) * 0.04;
  },
  startRowing() {
    this.rowing = true;
    this.missStreak = 0;
    msg("Row! Hit your notes. Missing one side makes the boat drift that way.");
    Rhythm.start([], {
      onJudge: (j) => {
        if (j.kind === "perfect" || j.kind === "good") {
          this.speed = Math.min(4.2, this.speed + (j.kind === "perfect" ? 0.75 : 0.5));
          this.oar[j.lane] = 1;
          this.missStreak = 0;
          Sound.paddle();
        } else if (j.kind === "miss") {
          this.heading += j.lane === 0 ? 0.13 : -0.13; // only the other oar pulled
          this.missStreak++;
          if (this.missStreak === 2 && Math.random() < 0.5) say("gull", "drift");
          if (this.missStreak >= 3) this.stopRowing("Rowing paused. Tap to row again.");
        }
      },
    }, { interval: 0.55 });
  },
  stopRowing(text) {
    Rhythm.stop();
    this.rowing = false;
    if (text) msg(text);
  },
  onRelease(lane, isSwipe) {
    if (!isSwipe && !this.rowing && !this.net.busy()) this.startRowing();
  },
  onSync(dt, q) {
    if (this.rowing) this.stopRowing();
    this.speed *= 0.3;
    this.net.onSync(dt, q);
  },
  preUpdate(dt) {
    const diff = wrapAngle(lookYaw() - this.heading);
    this.heading += clamp(diff, -1, 1) * 1.2 * dt * (0.2 + Math.min(1, this.speed / 2));
    this.speed *= Math.exp(-0.45 * dt);
    const fwd = new V3(-Math.sin(this.heading), 0, -Math.cos(this.heading));
    this.pos.addScaledVector(fwd, this.speed * dt);
    if (!inLake(this.pos, 2.5)) {
      const c = new V3(LAKE.cx - this.pos.x, 0, LAKE.cz - this.pos.z).normalize();
      this.pos.addScaledVector(c, 0.3);
      if (this.speed > 0.6) Sound.bump();
      this.speed *= 0.3;
    }
    this.boat.position.copy(this.pos);
    this.boat.position.y = WATER_Y - 0.1 + Math.sin(now() / 700) * 0.03;
    this.boat.rotation.set(Math.sin(now() / 900) * 0.02, this.heading, Math.sin(now() / 800) * 0.025);
    this.placeCam();
  },
  update(dt) {
    for (let i = 0; i < 2; i++) {
      this.oar[i] = Math.max(0, this.oar[i] - dt * 2.5);
      const s = i === 0 ? -1 : 1;
      this.oars[i].rotation.y = s * (Math.sin(this.oar[i] * Math.PI) * 0.9 - 0.2);
      this.oars[i].rotation.z = s * (this.oar[i] > 0 ? -0.15 : 0.1);
    }
    if (schools.length < 3) spawnSchool(15, 90);
    this.net.update(dt);
  },
};

// ---------------------------------------------------------------- game controller
const game = {
  mode: null,
  modeId: null,
  yarn: 0,
  pendingSwipe: null,
  start(id) {
    clearFish();
    Rhythm.stop();
    this.modeId = id;
    this.mode = modes[id];
    this.pendingSwipe = null;
    $("#menu").classList.add("hidden");
    $("#modeName").textContent = MODES_INFO[id];
    camera.position.copy(DOCK_CAM);
    look.pending = true;
    this.mode.enter();
    recenter(0);
    camera.quaternion.copy(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.mode.homePitch ?? -0.3, 0, 0, "YXZ")));
    msg(this.mode.intro);
    speech.lastGull = 0;
    sayLater(600, "gull", "start");
    resize();
  },
  stop() {
    if (!this.mode) return;
    Rhythm.stop();
    this.mode.exit();
    this.mode = null;
    this.modeId = null;
    clearFish();
    menuAmbient();
    reticle.visible = false;
    $("#speech").classList.add("off");
    $("#menu").classList.remove("hidden");
    renderStats();
  },
  prompt() {
    return this.mode?.prompt?.() ?? null;
  },
  tap(lane, t) {
    laneFlash[lane] = t;
    if (!this.mode) return;
    if (Rhythm.active) Rhythm.tap(lane, t);
    else this.mode.onTap?.(lane, t);
  },
  swipe(lane, dir, speed, t) {
    if (!this.mode) return;
    const want = this.mode.wantSwipe?.();
    if (!want || dir !== want) return;
    const p = this.pendingSwipe;
    if (p && p.lane !== lane && t - p.t <= pairMs()) {
      this.pendingSwipe = null;
      const dt = Math.abs(t - p.t);
      st(this.modeId).sync.push(dt);
      this.mode.onSync(dt, syncQ(dt), (speed + p.speed) / 2);
    } else this.pendingSwipe = { lane, dir, speed, t };
  },
  release(lane, isSwipe) {
    this.mode?.onRelease?.(lane, isSwipe);
  },
  update() {
    const p = this.pendingSwipe;
    if (p && now() - p.t > pairMs()) {
      this.pendingSwipe = null;
      const ms = st(this.modeId);
      ms.fizzles++;
      ms.tries++;
      fail(`Only hand ${p.lane + 1} swiped. Swipe TOGETHER!`, "fizzle");
      popCenter("NOT TOGETHER", "#ff6b6b");
    }
    if (this.mode && now() - speech.lastAny > 22000) say("gull", "idle");
  },
};

function menuAmbient() {
  spawnWanderers(6, 6, 50);
  spawnSchool(15, 45);
  spawnSchool(15, 45);
}

// ---------------------------------------------------------------- input
function setupPad(el, lane) {
  const active = new Map();
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    active.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now() });
    el.classList.add("down");
    Sound.init();
    game.tap(lane, now());
  });
  const end = (e, cancelled) => {
    const s = active.get(e.pointerId);
    if (!s) return;
    active.delete(e.pointerId);
    if (!active.size) el.classList.remove("down");
    if (cancelled) return;
    const dy = e.clientY - s.y;
    const dx = e.clientX - s.x;
    const dt = Math.max(16, now() - s.t);
    const isSwipe = Math.abs(dy) > 26 && dt < 700 && Math.abs(dy) > Math.abs(dx) * 0.8;
    if (isSwipe) game.swipe(lane, dy < 0 ? "up" : "down", Math.abs(dy) / innerHeight / (dt / 1000), now());
    game.release(lane, isSwipe);
  };
  el.addEventListener("pointerup", (e) => end(e, false));
  el.addEventListener("pointercancel", (e) => end(e, true));
}
setupPad($("#padL"), 0);
setupPad($("#padR"), 1);

const view = $("#view");
let drag = null;
view.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try {
    view.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
});
view.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  dragLook(e.clientX - drag.x, e.clientY - drag.y);
  drag.x = e.clientX;
  drag.y = e.clientY;
});
const endDrag = () => (drag = null);
view.addEventListener("pointerup", endDrag);
view.addEventListener("pointercancel", endDrag);
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("touchmove", (e) => {
  if (!e.target.closest("#menu")) e.preventDefault();
}, { passive: false });

const KEYMAP = {
  f: ["tap", 0], j: ["tap", 1],
  r: ["swipe", 0, "up"], u: ["swipe", 1, "up"],
  v: ["swipe", 0, "down"], n: ["swipe", 1, "down"],
};
addEventListener("keydown", (e) => {
  if (e.key.startsWith("Arrow")) {
    look.keys[e.key] = true;
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  const k = KEYMAP[e.key.toLowerCase()];
  if (!k) {
    if (e.key === "Escape") game.stop();
    return;
  }
  Sound.init();
  const lane = k[1];
  const pad = lane ? $("#padR") : $("#padL");
  pad.classList.add("down");
  setTimeout(() => pad.classList.remove("down"), 90);
  if (k[0] === "tap") {
    game.tap(lane, now());
    game.release(lane, false);
  } else {
    game.tap(lane, now());
    game.swipe(lane, k[2], 2.0, now());
    game.release(lane, true);
  }
});
addEventListener("keyup", (e) => {
  if (e.key.startsWith("Arrow")) look.keys[e.key] = false;
});

$("#back").addEventListener("click", () => game.stop());
$("#recenter").addEventListener("click", () => recenter(game.mode?.homeYaw?.() ?? 0));
for (const b of document.querySelectorAll("[data-mode]")) {
  b.addEventListener("click", () => {
    Sound.init();
    enableGyro();
    game.start(b.dataset.mode);
  });
}
const winInput = $("#win");
winInput.value = settings.win;
$("#winVal").textContent = settings.win;
winInput.addEventListener("input", () => {
  settings.win = Number(winInput.value);
  $("#winVal").textContent = settings.win;
  store.set("win", settings.win);
});

function renderStats() {
  const rows = Object.keys(MODES_INFO)
    .filter((m) => stats[m])
    .map((m) => {
      const s = stats[m];
      const avg = s.sync.length ? Math.round(s.sync.reduce((a, b) => a + b, 0) / s.sync.length) + " ms" : "–";
      const hit = s.notes ? Math.round((100 * s.hits) / s.notes) + "%" : "–";
      return `<tr><td>${MODES_INFO[m]}</td><td>${s.tries}</td><td>${s.catches}</td><td>${s.yarn}</td><td>${avg}</td><td>${s.fizzles}</td><td>${hit}</td></tr>`;
    });
  $("#stats").innerHTML = rows.length
    ? `<tr><th>Mode</th><th>Tries</th><th>Fish</th><th>🧶</th><th>Ø Δ</th><th>Solo</th><th>Beat</th></tr>${rows.join("")}`
    : `<tr><td style="opacity:.6">No attempts yet. Ø Δ = average time between the two swipes, Solo = only one hand swiped, Beat = rhythm notes hit.</td></tr>`;
}

// ---------------------------------------------------------------- loop
function resize() {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 74 : 62;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
renderStats();
menuAmbient();

let last = now();
let clock = 0;
function frame() {
  const t = now();
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  clock += dt;
  if (game.mode) {
    updateLook(dt);
    game.mode.preUpdate?.(dt);
    camera.updateMatrixWorld();
    game.mode.update(dt);
    const status = look.has ? "📱 gyro" : "👆 drag";
    if ($("#look").textContent !== status) $("#look").textContent = status;
  } else {
    const a = clock * 0.05;
    camera.position.set(Math.sin(a) * 12, 7, -10 + Math.cos(a) * 12);
    camera.lookAt(0, 0, -40);
  }
  camera.updateMatrixWorld();
  updateSchools(dt);
  updateFish(dt);
  updateRipples(dt);
  updateWater(clock);
  updateGull(dt);
  Rhythm.update();
  game.update();
  if (t > speech.until) $("#speech").classList.add("off");
  drawLanes();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// debug handle for automated smoke tests
window.__catchLab = { game, fishes, Rhythm, aimPoint, look };
