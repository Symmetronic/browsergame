// Calm lake soundscape and soft game sounds, all generated with Web Audio,
// plus spoken lines through the browser's speech synthesis.
const rand = (a, b) => a + Math.random() * (b - a);

let ctx = null;
let master = null;
let natureBus = null;
let noiseBuf = null;
let speaker = false; // only the speaker phone plays world sound and voices
let ambienceOn = false;
const timers = [];

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 7000;
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(soft).connect(comp).connect(ctx.destination);
    natureBus = ctx.createGain();
    natureBus.gain.value = 0;
    natureBus.connect(master);
    // brown-ish noise: smoother than white noise, no hiss
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      d[i] = last * 3.2;
    }
  }
  if (ctx.state === "suspended") ctx.resume();
  primeSpeech();
}

export function setSpeaker(on) {
  speaker = on;
  if (on) startAmbience();
  else stopAmbience();
}

function env(g, t, vol, attack, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function tone(freq, dur, { type = "sine", vol = 0.2, when = 0, glide = null, attack = 0.008, pan = 0, out = master } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
  env(g, t, vol, attack, dur);
  let node = o.connect(g);
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, { type = "lowpass", freq = 800, freqTo = null, q = 0.7, vol = 0.2, when = 0, attack = 0.02, out = master } = {}) {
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
  env(g, t, vol, attack, dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 3);
  s.stop(t + dur + 0.05);
}

// ---------------------------------------------------------------- nature ambience
function loopNoise(filterType, freq, q, vol) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = vol;
  // slow random-ish swell
  const lfo = ctx.createOscillator();
  lfo.frequency.value = rand(0.05, 0.12);
  const lg = ctx.createGain();
  lg.gain.value = vol * 0.6;
  lfo.connect(lg).connect(g.gain);
  s.connect(f).connect(g).connect(natureBus);
  s.start(0, Math.random() * 3);
  lfo.start();
}

let ambienceBuilt = false;
function startAmbience() {
  if (!ctx || ambienceOn) return;
  ambienceOn = true;
  if (!ambienceBuilt) {
    ambienceBuilt = true;
    loopNoise("lowpass", 380, 0.5, 0.22); // water body
    loopNoise("bandpass", 1400, 0.4, 0.035); // breeze in the reeds
  }
  natureBus.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
  schedule(lap, 1.2, 3.5);
  schedule(bird, 5, 14);
}
function stopAmbience() {
  ambienceOn = false;
  while (timers.length) clearTimeout(timers.pop());
  if (natureBus) natureBus.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
}
function schedule(fn, min, max) {
  const id = setTimeout(() => {
    if (!ambienceOn) return;
    fn();
    schedule(fn, min, max);
  }, rand(min, max) * 1000);
  timers.push(id);
  if (timers.length > 20) timers.shift();
}
function lap() {
  // a small wave against the pier: soft lowpassed swash
  noise(rand(0.5, 0.9), { freq: rand(500, 900), freqTo: 250, vol: rand(0.05, 0.1), attack: 0.12, out: natureBus });
}
function bird() {
  // distant songbird: a short phrase of soft sine chirps
  const base = rand(2200, 3400);
  const pan = rand(-0.7, 0.7);
  const notes = 2 + Math.floor(Math.random() * 4);
  let t = 0;
  for (let i = 0; i < notes; i++) {
    const f = base * rand(0.85, 1.2);
    tone(f, rand(0.07, 0.14), { vol: 0.018, when: t, glide: f * rand(0.8, 1.3), pan, out: natureBus });
    t += rand(0.1, 0.2);
  }
}

// ---------------------------------------------------------------- game sounds (soft)
const SFX = {
  tock(kind) {
    // wooden tap: local feedback on the hand phone
    if (kind === "perfect") tone(880, 0.12, { vol: 0.16 });
    else if (kind === "good") tone(660, 0.12, { vol: 0.13 });
    else if (kind === "miss") tone(170, 0.25, { vol: 0.12, glide: 130 });
    else tone(420, 0.06, { vol: 0.05 });
    noise(0.04, { type: "bandpass", freq: 1800, q: 2, vol: 0.05, attack: 0.002 });
  },
  cast() {
    noise(0.5, { type: "bandpass", freq: 500, freqTo: 1600, q: 1.2, vol: 0.12, attack: 0.08 });
  },
  plop() {
    tone(320, 0.16, { vol: 0.22, glide: 720 });
  },
  nibble() {
    tone(420, 0.1, { vol: 0.12, glide: 650 });
  },
  bite() {
    tone(880, 0.6, { vol: 0.12 });
    tone(1320, 0.5, { vol: 0.08, when: 0.08 });
  },
  splash(big = false) {
    noise(big ? 0.8 : 0.45, { freq: 1600, freqTo: 260, vol: big ? 0.2 : 0.12, attack: 0.01 });
  },
  catch() {
    [523, 587, 659, 784, 1047].forEach((f, i) => {
      tone(f, 0.5, { vol: 0.1, when: i * 0.09 });
      tone(f * 2, 0.25, { vol: 0.025, when: i * 0.09 });
    });
  },
  snap() {
    tone(260, 0.5, { type: "triangle", vol: 0.12, glide: 90 });
  },
  fail() {
    tone(392, 0.3, { vol: 0.09 });
    tone(330, 0.45, { vol: 0.09, when: 0.18 });
  },
  hooked() {
    tone(660, 0.18, { vol: 0.1 });
    tone(990, 0.3, { vol: 0.1, when: 0.1 });
  },
};

export function local(name, ...args) {
  SFX[name]?.(...args);
}
export function world(name, ...args) {
  if (speaker) SFX[name]?.(...args);
}

// ---------------------------------------------------------------- speech
let voices = [];
function loadVoices() {
  try {
    voices = window.speechSynthesis?.getVoices() || [];
  } catch {
    voices = [];
  }
}
if (window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}
let primed = false;
function primeSpeech() {
  if (primed || !window.speechSynthesis) return;
  primed = true;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}
function pickVoice() {
  const en = voices.filter((v) => /^en/i.test(v.lang));
  return (
    en.find((v) => /en-GB/i.test(v.lang) && /daniel|arthur|male|google uk/i.test(v.name)) ||
    en.find((v) => /en-GB/i.test(v.lang)) ||
    en.find((v) => /en-US/i.test(v.lang)) ||
    en[0] ||
    null
  );
}
const VOICE = {
  gull: { pitch: 1.5, rate: 1.08 },
  fish: { pitch: 0.75, rate: 1.0 },
  small: { pitch: 1.9, rate: 1.15 },
};
export function speak(text, who = "gull") {
  if (!speaker || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang || "en-GB";
    const p = VOICE[who] || VOICE.gull;
    u.pitch = p.pitch;
    u.rate = p.rate;
    u.volume = 0.9;
    window.speechSynthesis.speak(u);
  } catch {
    /* speech not available */
  }
}
