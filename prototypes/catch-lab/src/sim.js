// Host-side simulation of the pier: fish, cast, bite, strike and the fight.
// Every phone renders the snapshot it produces; only the host runs this.
import * as THREE from "three";
import { CAT_POS, FISH_Y, LAKE, SPECIES, WATER_Y, clamp, hdist, inLake, rand } from "./world.js";
import { aimPoint, angleTo, cameraPos } from "./pose.js";

const V3 = THREE.Vector3;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Success: a pompous royal advisor. Failure: dry sarcasm.
export const LINES = {
  start: ["The pier awaits, my liege.", "Your Majesty's fish await. Allegedly."],
  goodCast: ["A cast fit for a king!", "Exquisite form, my lords."],
  hooked: ["The hook is set, sire!", "We have it, my liege!"],
  catchSmall: ["A minnow, sire. Modest. Magnificent.", "Small, my liege, yet noble."],
  catchMid: ["My liege, a perch of rare distinction!", "Fetch the royal bucket!", "The pier rejoices, sire!"],
  catchBig: ["Golden carp! The realm is saved!", "History will remember this fish, sire!"],
  fizzle: ["Bold. Wrong, but bold.", "Together. It's one word.", "Solo careers rarely work."],
  early: ["Patience. Ever heard of it?", "And... it's gone. Nice."],
  stolen: ["Free snack. Thanks.", "The fish says thanks."],
  offStrike: ["One paw. Adorable.", "Sync? Never heard of her."],
  snap: ["Snap. Classic.", "That line had dreams."],
  lost: ["Eyes on the fish, genius.", "Admiring the clouds?"],
  escape: ["Bye, dinner.", "Gone. Like your dignity."],
  shore: ["That's a bush.", "The reeds say hi."],
  short: ["Mighty. For a sneeze.", "Swipe like you mean it."],
  noBite: ["Empty water. Bold choice.", "Nobody home. Aim at fish."],
  idle: ["Any time now.", "The fish are napping. Like you."],
};
const FISH_LINES = {
  bait: ["Ooh, snack?", "Free worm? Don't mind if I do."],
  hooked: ["Unhand me, furball!", "I want a lawyer!"],
  escape: ["Ha! Later, kitties!", "Blub you!"],
};

function pickSpecies() {
  let r = Math.random() * SPECIES.reduce((s, x) => s + x.weight, 0);
  for (let i = 0; i < SPECIES.length; i++) if ((r -= SPECIES[i].weight) <= 0) return i;
  return 0;
}
function randomLakePoint(minD, maxD) {
  for (let i = 0; i < 80; i++) {
    const p = new V3(LAKE.cx + rand(-1, 1) * LAKE.rx, FISH_Y, LAKE.cz + rand(-1, 1) * LAKE.rz);
    const d = hdist(p, CAT_POS);
    if (inLake(p, 3) && d >= minD && d <= maxD) return p;
  }
  return new V3(LAKE.cx, FISH_Y, LAKE.cz);
}

export class Sim {
  constructor({ emit, now, tipPos, win }) {
    this.emit = emit; // (event) -> all phones
    this.now = now; // host clock in ms
    this.tipPos = tipPos;
    this.win = win; // sync window ms
    this.look = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0, "YXZ"));
    this.assist = false;
    this.phase = "aim";
    this.fish = [];
    this.nextId = 1;
    this.bob = null;
    this.yarn = 0;
    this.count = 0;
    this.pending = null;
    this.tension = 0;
    this.progress = 0;
    this.onFish = true;
    this.hooked = null;
    this.notes = new Map();
    this.lastSpeech = 0;
    this.lastGull = -1e9;
    this.lastLine = {};
    for (let i = 0; i < 14; i++) this.spawn(4, 32);
    setTimeout(() => this.say("gull", "start", true), 900);
  }

  // ---------------------------------------------------------------- helpers
  spawn(minD, maxD) {
    const f = {
      id: this.nextId++, sp: pickSpecies(), pos: randomLakePoint(minD, maxD), vel: new V3(), target: null,
      retarget: 0, mode: "wander", fleeT: 0, flee: new V3(), jumpT: -1, nextJump: rand(3, 14), phase: rand(0, 9), yaw: 0,
    };
    f.target = f.pos.clone();
    this.fish.push(f);
    return f;
  }
  say(who, key, force = false, fishSp = null) {
    const pool = who === "gull" ? LINES[key] : FISH_LINES[key];
    if (!pool) return;
    const t = this.now();
    if (!force && t - this.lastGull < 4000) return;
    let text = pick(pool);
    if (pool.length > 1 && text === this.lastLine[key]) text = pool.find((l) => l !== text);
    this.lastLine[key] = text;
    this.lastSpeech = t;
    if (who === "gull") this.lastGull = t;
    const sp = fishSp === null ? null : SPECIES[fishSp];
    this.emit({ k: "say", who, name: sp ? sp.name : "Gus the Gull", voice: sp ? sp.voice : "gull", text });
  }
  sayLater(ms, who, key) {
    setTimeout(() => this.say(who, key, true), ms);
  }
  msg(text) {
    this.emit({ k: "msg", text });
  }
  sfx(n, a) {
    this.emit({ k: "sfx", n, a });
  }
  ripple(p, s = 1) {
    this.emit({ k: "ripple", x: p.x, z: p.z, s });
  }
  fail(text, key, fishSp = null) {
    this.sfx("fail");
    this.msg(text);
    if (fishSp !== null) {
      this.say("fish", "escape", true, fishSp);
      if (key) this.sayLater(1800, "gull", key);
    } else if (key) this.say("gull", key, true);
  }
  syncQ(dt) {
    return clamp(1 - dt / (this.win * 3), 0, 1);
  }
  pairMs() {
    return Math.max(600, this.win * 4);
  }

  // ---------------------------------------------------------------- inputs from phones
  setLook(q, assist) {
    this.look.fromArray(q);
    this.assist = !!assist;
  }
  swipe(lane, dir, speed, at) {
    if (dir !== "up" || (this.phase !== "aim" && this.phase !== "wait")) return;
    const p = this.pending;
    if (p && p.lane !== lane && Math.abs(at - p.at) <= this.pairMs()) {
      this.pending = null;
      const dt = Math.abs(at - p.at);
      this.cast(dt, this.syncQ(dt), (speed + p.speed) / 2);
    } else this.pending = { lane, speed, at };
  }
  tap(lane, at) {
    if (this.phase === "nibble") {
      this.lose(this.hookCand);
      this.fail("Too early. You spooked it!", "early");
      this.startBack();
    } else if (this.phase === "bite") {
      this.strike[lane] = at;
      if (this.strike[0] !== null && this.strike[1] !== null) {
        const dt = Math.abs(this.strike[0] - this.strike[1]);
        this.emit({ k: "pop", text: `strike Δ ${Math.round(dt)} ms`, q: this.syncQ(dt) });
        if (dt > this.win * 2.5) {
          const f = this.hookCand;
          this.lose(f);
          this.fail(`Strike out of sync (Δ ${Math.round(dt)} ms). It spat the hook.`, "offStrike", f ? f.sp : null);
          this.startBack();
        } else this.startFight();
      }
    }
  }
  judge(id, kind) {
    const n = this.notes.get(id);
    if (this.phase !== "fight" || (n && n.j)) return;
    if (n) n.j = kind;
    if (kind === "miss") this.tension += 0.22;
    else if (kind === "stray") this.tension += 0.05;
    else if (this.onFish) {
      this.progress += 1 / this.need;
      this.tension = Math.max(0, this.tension - 0.06);
    }
    if (this.tension >= 1) this.snap();
    else if (this.progress >= 1 - 1e-6) this.landFish();
  }

  // ---------------------------------------------------------------- phases
  cast(dt, q, speed) {
    const ap = aimPoint(this.look);
    this.emit({ k: "pop", text: `cast Δ ${Math.round(dt)} ms`, q });
    if (!ap) {
      this.fail("Look at the water to aim.", null);
      return;
    }
    this.lose(this.hookCand);
    const from = cameraPos(this.look);
    const dir = new V3(ap.x - from.x, 0, ap.z - from.z);
    const want = dir.length();
    dir.normalize();
    const cap = 6 + 22 * clamp(speed / 2.2, 0, 1);
    const dist = Math.min(want, cap);
    const land = new V3(from.x + dir.x * dist, WATER_Y, from.z + dir.z * dist);
    const err = (1 - q) * 4 * rand(0.4, 1);
    const a = rand(0, Math.PI * 2);
    land.x += Math.cos(a) * err;
    land.z += Math.sin(a) * err;
    this.land = land;
    this.short = cap < want - 1.5;
    this.castDt = dt;
    this.flightFrom = this.tipPos();
    this.phase = "flight";
    this.t = 0;
    this.sfx("cast");
    if (q > 0.85 && Math.random() < 0.4) this.say("gull", "goodCast");
  }
  lose(f) {
    if (f && this.fish.includes(f)) {
      f.mode = "wander";
      f.fleeT = 1.8;
      f.flee.copy(this.land || CAT_POS);
    }
    this.hookCand = null;
  }
  startBite() {
    this.phase = "bite";
    this.biteT = 0;
    this.strike = [null, null];
    this.sfx("bite");
    this.ripple(this.land, 0.6);
    this.msg("BITE! Both paws tap NOW!");
  }
  startFight() {
    const f = this.hookCand;
    this.hooked = f;
    f.mode = "hooked";
    this.phase = "fight";
    this.tension = 0;
    this.progress = 0;
    this.need = SPECIES[f.sp].notes;
    this.fightBase = Math.atan2(-(f.pos.x - CAT_POS.x), -(f.pos.z - CAT_POS.z));
    this.fightAng = 0;
    this.fightTarget = rand(-0.5, 0.5);
    this.fightRetarget = rand(1, 2);
    this.fightDist0 = Math.max(4, hdist(f.pos, CAT_POS));
    this.sfx("hooked");
    this.say("gull", "hooked", true);
    this.msg(`${SPECIES[f.sp].name} hooked! Paws: tap the beat. Eyes: keep it in the circle!`);
    // note schedule in host time; each paw phone judges its own lane
    const sp = SPECIES[f.sp];
    const start = this.now() + 1700;
    const notes = [];
    let lane = Math.random() < 0.5 ? 0 : 1;
    let t = start;
    const total = this.need * 3;
    for (let i = 0; i < total; i++) {
      if (i > 0 && i % 6 === 5) {
        notes.push({ id: this.nextId++, lane: 0, t, dbl: 1 }, { id: this.nextId++, lane: 1, t, dbl: 1 });
        t += sp.tempo * 1000 * 1.4;
      } else {
        notes.push({ id: this.nextId++, lane, t });
        lane ^= 1;
        t += sp.tempo * 1000;
      }
    }
    this.notes = new Map(notes.map((n) => [n.id, n]));
    this.notesEnd = t + 600;
    this.emit({ k: "notes", notes });
  }
  stopNotes() {
    this.notes = new Map();
    this.emit({ k: "notesStop" });
  }
  snap() {
    const f = this.hooked;
    this.stopNotes();
    this.sfx("snap");
    this.release(f);
    this.fail("Snap! The line broke.", "snap", f.sp);
    this.startBack();
  }
  release(f) {
    if (!f) return;
    f.mode = "wander";
    f.fleeT = 2;
    f.flee.copy(CAT_POS);
    this.hooked = null;
    this.hookCand = null;
  }
  landFish() {
    const f = this.hooked;
    this.stopNotes();
    const sp = SPECIES[f.sp];
    this.yarn += sp.yarn;
    this.count++;
    this.carry = f;
    this.hooked = null;
    this.hookCand = null;
    this.sfx("catch");
    this.msg(`Caught a ${sp.name}! +${sp.yarn} 🧶 · cast Δ ${Math.round(this.castDt)} ms`);
    this.emit({ k: "caught", sp: f.sp });
    this.say("gull", sp.yarn >= 15 ? "catchBig" : sp.yarn >= 5 ? "catchMid" : "catchSmall", true);
    this.startBack();
  }
  startBack() {
    this.phase = "back";
    this.t = 0;
    this.backFrom = this.bob ? this.bob.clone() : this.tipPos();
    this.pending = null;
  }

  // ---------------------------------------------------------------- tick
  update(dt) {
    const now = this.now();
    if (this.pending && now - this.pending.at > this.pairMs() + 150) {
      const lane = this.pending.lane;
      this.pending = null;
      this.emit({ k: "pop", text: "NOT TOGETHER", q: 0 });
      this.fail(`Only paw ${lane + 1} swiped. Swipe together!`, "fizzle");
    }
    if (now - this.lastSpeech > 25000) this.say("gull", "idle");
    if (this.fish.filter((f) => f.mode !== "carried").length < 12) this.spawn(10, 32);
    const tip = this.tipPos();

    switch (this.phase) {
      case "flight": {
        this.t += dt / 0.8;
        const k = Math.min(1, this.t);
        const p = new V3().lerpVectors(this.flightFrom, this.land, k);
        p.y = this.flightFrom.y * (1 - k) + WATER_Y * k + Math.sin(Math.PI * k) * (1.2 + hdist(this.flightFrom, this.land) * 0.12);
        this.bob = p;
        if (this.t >= 1) {
          if (!inLake(this.land, 0.3)) {
            this.fail("The bobber is stuck in the reeds!", "shore");
            this.startBack();
            break;
          }
          this.ripple(this.land, 0.5);
          this.sfx("plop");
          this.phase = "wait";
          this.waitT = 0;
          this.msg(this.short ? "Short cast. Swipe faster to throw farther." : "Waiting for a bite… don't tap yet!");
          if (this.short) this.say("gull", "short");
          const cand = this.fish
            .filter((f) => f.mode === "wander" && f.jumpT < 0 && hdist(f.pos, this.land) < 8)
            .sort((a, b) => hdist(a.pos, this.land) - hdist(b.pos, this.land))[0];
          if (cand) {
            cand.mode = "bait";
            cand.target = this.land.clone();
            this.hookCand = cand;
          }
        }
        break;
      }
      case "wait": {
        this.waitT += dt;
        this.bob = new V3(this.land.x, WATER_Y + Math.sin(now / 300) * 0.02, this.land.z);
        const f = this.hookCand;
        if (f && hdist(f.pos, this.land) < 0.7) {
          this.phase = "nibble";
          this.nibbles = 1 + Math.floor(Math.random() * 3);
          this.nibT = rand(0.7, 1.4);
          if (Math.random() < 0.35) this.say("fish", "bait", true, f.sp);
        } else if (!f && this.waitT > 4.5 && this.waitT - dt <= 4.5) {
          this.msg("Nothing bites here. Cast near jumping fish!");
          this.say("gull", "noBite");
        }
        break;
      }
      case "nibble": {
        this.nibT -= dt;
        this.dip = Math.max(0, (this.dip || 0) - dt * 3);
        this.bob = new V3(this.land.x, WATER_Y - this.dip * 0.12, this.land.z);
        if (this.nibT <= 0) {
          this.nibbles--;
          if (this.nibbles > 0) {
            this.nibT = rand(0.8, 1.7);
            this.dip = 1;
            this.sfx("nibble");
            this.ripple(this.land, 0.3);
          } else this.startBite();
        }
        break;
      }
      case "bite": {
        this.biteT += dt;
        this.bob = new V3(this.land.x, WATER_Y - 0.22, this.land.z);
        if (this.biteT > 0.85 + this.win / 1000) {
          const one = this.strike[0] !== null || this.strike[1] !== null;
          this.lose(this.hookCand);
          this.fail(one ? "Only one paw struck. Too slow together!" : "Too slow. It stole the bait!", one ? "offStrike" : "stolen");
          this.startBack();
        }
        break;
      }
      case "fight": {
        const f = this.hooked;
        const sp = SPECIES[f.sp];
        this.fightRetarget -= dt;
        if (this.fightRetarget <= 0) {
          this.fightRetarget = rand(0.9, 2.2);
          this.fightTarget = rand(-0.75, 0.75);
        }
        this.fightAng += clamp(this.fightTarget - this.fightAng, -1, 1) * sp.wiggle * 2 * dt;
        const dist = this.fightDist0 + (2.4 - this.fightDist0) * clamp(this.progress, 0, 1);
        const yaw = this.fightBase + this.fightAng;
        f.pos.set(CAT_POS.x - Math.sin(yaw) * dist, WATER_Y - 0.08, CAT_POS.z - Math.cos(yaw) * dist);
        f.yaw = yaw + Math.PI + Math.sin(now / 120) * 0.6;
        if (Math.random() < dt * 0.6) this.ripple(f.pos, 0.5);
        this.bob = f.pos.clone().setY(WATER_Y + 0.05);
        const ang = angleTo(this.look, f.pos);
        const was = this.onFish;
        this.onFish = this.assist || ang < 0.21;
        if (!this.onFish) this.tension += 0.24 * dt;
        else this.tension = Math.max(0, this.tension - 0.03 * dt);
        if (was && !this.onFish) this.say("gull", "lost");
        if (this.tension >= 1) this.snap();
        else if (now > this.notesEnd) {
          this.stopNotes();
          this.release(f);
          this.fail("It tired you out and slipped away.", "escape", f.sp);
          this.startBack();
        }
        break;
      }
      case "back": {
        this.t += dt / 0.5;
        const k = Math.min(1, this.t);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        this.bob = new V3().lerpVectors(this.backFrom, tip, e);
        if (this.carry) this.carry.pos.copy(this.bob).y -= 0.2;
        if (k >= 1) {
          if (this.carry) this.fish.splice(this.fish.indexOf(this.carry), 1);
          this.carry = null;
          this.bob = null;
          this.phase = "aim";
          this.tension = 0;
          this.progress = 0;
        }
        break;
      }
      default:
        this.bob = null;
    }
    if (this.carry) this.carry.mode = "carried";
    this.updateFish(dt);
  }

  updateFish(dt) {
    for (const f of this.fish) {
      f.phase += dt * 8;
      if (f.mode === "hooked" || f.mode === "carried") continue;
      const sp = SPECIES[f.sp];
      let tgt;
      let spd = sp.speed * 0.5;
      if (f.fleeT > 0) {
        f.fleeT -= dt;
        const away = f.pos.clone().sub(f.flee).setY(0);
        if (away.lengthSq() < 0.01) away.set(rand(-1, 1), 0, rand(-1, 1));
        tgt = f.pos.clone().add(away.normalize().multiplyScalar(6));
        spd = sp.speed * 2.2;
      } else if (f.mode === "bait") {
        tgt = f.target;
        spd = Math.max(0.9, sp.speed * 0.7);
      } else {
        f.retarget -= dt;
        if (f.retarget <= 0 || hdist(f.pos, f.target) < 1) {
          f.target = randomLakePoint(3, 34);
          f.retarget = rand(4, 10);
        }
        tgt = f.target;
      }
      const d = tgt.clone().sub(f.pos).setY(0);
      const dist = d.length();
      const want = dist > 0.001 ? d.multiplyScalar((spd * Math.min(1, dist / 1.2)) / dist) : d;
      f.vel.lerp(want, Math.min(1, dt * 2));
      f.pos.addScaledVector(f.vel, dt);
      if (!inLake(f.pos, 1.5)) {
        const c = new V3(LAKE.cx - f.pos.x, 0, LAKE.cz - f.pos.z).normalize();
        f.pos.addScaledVector(c, dt * 2);
        f.vel.addScaledVector(c, dt * 3);
      }
      let y = FISH_Y + Math.sin(f.phase * 0.3) * 0.05;
      f.pitch = 0;
      if (f.jumpT >= 0) {
        f.jumpT += dt;
        const k = Math.min(1, f.jumpT / 0.9);
        y = FISH_Y + 1.3 * Math.sin(Math.PI * k);
        f.pitch = Math.cos(Math.PI * k) * 1.2;
        if (k >= 1) {
          f.jumpT = -1;
          this.ripple(f.pos, 0.9);
          if (hdist(f.pos, CAT_POS) < 20) this.sfx("splash");
        }
      } else if (f.mode === "wander") {
        f.nextJump -= dt;
        if (f.nextJump <= 0) {
          f.nextJump = rand(6, 16);
          f.jumpT = 0;
          this.ripple(f.pos, 0.5);
        }
      }
      f.pos.y = y;
      if (f.vel.lengthSq() > 0.0004) f.yaw = Math.atan2(f.vel.x, f.vel.z);
    }
  }

  snapshot() {
    return {
      t: "snap",
      ph: this.phase,
      q: this.look.toArray().map((v) => +v.toFixed(4)),
      bob: this.bob ? [+this.bob.x.toFixed(2), +this.bob.y.toFixed(3), +this.bob.z.toFixed(2)] : null,
      fish: this.fish.map((f) => [f.id, f.sp, +f.pos.x.toFixed(2), +f.pos.y.toFixed(2), +f.pos.z.toFixed(2), +f.yaw.toFixed(2), +(f.pitch || 0).toFixed(2), f.mode === "hooked" ? 1 : 0]),
      hk: this.hooked ? this.hooked.id : 0,
      ten: +clamp(this.tension, 0, 1).toFixed(3),
      prog: +clamp(this.progress, 0, 1).toFixed(3),
      on: this.onFish ? 1 : 0,
      pend: this.pending ? this.pending.lane : -1,
      yarn: this.yarn,
      n: this.count,
    };
  }
}
