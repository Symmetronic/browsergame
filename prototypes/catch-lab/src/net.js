// Peer-to-peer rooms over PeerJS: the host is the authority, guests connect to it in a star.
import { Peer } from "peerjs";

const PREFIX = "catchlab-v2-";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export const net = {
  mode: "solo", // solo | host | guest
  peer: null,
  conns: new Map(),
  toHost: null,
  offset: 0, // guest: host clock minus local clock
  rtt: null,
  selfId: "host",
  onMsg: null, // (fromId, msg) on host; (msg) on guest
  onPeerJoin: null,
  onPeerLeave: null,
  onClose: null,
};

export function hostNow() {
  return performance.now() + net.offset;
}

export function makeCode() {
  let s = "";
  for (let i = 0; i < 4; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return s;
}

function peerOpts() {
  // ?signal=host:port points at a self-hosted PeerJS server (used for local testing)
  const s = new URLSearchParams(location.search).get("signal");
  if (!s) return { debug: 0 };
  const [host, port] = s.split(":");
  return { host, port: Number(port || 9000), path: "/", secure: location.protocol === "https:", debug: 0 };
}

export function openRoom(code) {
  close();
  return new Promise((resolve, reject) => {
    const peer = new Peer(PREFIX + code, peerOpts());
    net.peer = peer;
    let opened = false;
    peer.on("open", () => {
      opened = true;
      net.mode = "host";
      net.selfId = "host";
      net.offset = 0;
      resolve(code);
    });
    peer.on("error", (e) => {
      if (!opened) reject(e);
    });
    peer.on("disconnected", () => {
      // keep existing data channels; try to stay reachable for new joiners
      try {
        if (!peer.destroyed) peer.reconnect();
      } catch {
        /* ignore */
      }
    });
    peer.on("connection", (conn) => {
      conn.on("open", () => {
        net.conns.set(conn.peer, conn);
        net.onPeerJoin?.(conn.peer);
      });
      conn.on("data", (d) => {
        if (d && d.t === "ping") conn.send({ t: "pong", a: d.a, h: performance.now() });
        else net.onMsg?.(conn.peer, d);
      });
      const gone = () => {
        if (net.conns.delete(conn.peer)) net.onPeerLeave?.(conn.peer);
      };
      conn.on("close", gone);
      conn.on("error", gone);
    });
  });
}

export function joinRoom(code) {
  close();
  return new Promise((resolve, reject) => {
    const peer = new Peer(peerOpts());
    net.peer = peer;
    let done = false;
    const fail = (e) => {
      if (done) return;
      done = true;
      reject(e);
    };
    const timer = setTimeout(() => fail(new Error("timeout")), 15000);
    peer.on("error", (e) => {
      if (!done) fail(e);
      else net.onClose?.();
    });
    peer.on("open", (id) => {
      const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: "json" });
      conn.on("open", () => {
        clearTimeout(timer);
        done = true;
        net.mode = "guest";
        net.selfId = id;
        net.toHost = conn;
        startClockSync();
        resolve();
      });
      conn.on("data", (d) => {
        if (d && d.t === "pong") onPong(d);
        else net.onMsg?.(d);
      });
      conn.on("close", () => net.onClose?.());
      conn.on("error", () => net.onClose?.());
    });
  });
}

// ---------------------------------------------------------------- clock sync (guest)
const samples = [];
let syncTimer = null;
function startClockSync() {
  samples.length = 0;
  let n = 0;
  const tick = () => {
    if (net.mode !== "guest" || !net.toHost) return;
    net.toHost.send({ t: "ping", a: performance.now() });
    n++;
    syncTimer = setTimeout(tick, n < 8 ? 250 : 2000);
  };
  tick();
}
function onPong(d) {
  const now = performance.now();
  const rtt = now - d.a;
  samples.push({ rtt, off: d.h + rtt / 2 - now });
  if (samples.length > 12) samples.shift();
  const best = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
  net.offset = best.off;
  net.rtt = Math.round(best.rtt);
}

// ---------------------------------------------------------------- sending
export function toHost(msg) {
  if (net.mode === "guest") {
    try {
      net.toHost?.send(msg);
    } catch {
      /* closed */
    }
  } else net.onMsg?.(net.selfId, msg); // host or solo talks to itself
}
export function broadcast(msg) {
  for (const c of net.conns.values()) {
    try {
      c.send(msg);
    } catch {
      /* closed */
    }
  }
}
export function sendTo(id, msg) {
  try {
    net.conns.get(id)?.send(msg);
  } catch {
    /* closed */
  }
}

export function close() {
  clearTimeout(syncTimer);
  try {
    net.peer?.destroy();
  } catch {
    /* ignore */
  }
  net.peer = null;
  net.conns.clear();
  net.toHost = null;
  net.mode = "solo";
  net.selfId = "host";
  net.offset = 0;
}
