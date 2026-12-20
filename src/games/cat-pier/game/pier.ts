import {
  Judgement,
  Sound,
  Step,
  type MatchEvent,
  type Note,
  type PierView,
} from "#/src/games/cat-pier/game/events.ts";
import { Mode, type Fish } from "#/src/games/cat-pier/game/fish.ts";
import {
  aimPoint,
  angleTo,
  cameraPosition,
  catPosition,
  flatDistance,
  homeLook,
  inLake,
  rodTip,
  type Look,
  type Point,
} from "#/src/games/cat-pier/game/lake.ts";
import {
  Cue,
  FISH_LINES,
  FishCue,
  GULL_LINES,
  pickLine,
} from "#/src/games/cat-pier/game/lines.ts";
import { buy, Item, type Purse } from "#/src/games/cat-pier/game/shop.ts";
import {
  BIG_VALUE,
  FEEL,
  HEIGHTS,
  RARE_VALUE,
  SPECIES,
  Voice,
  type Species,
  type Team,
} from "#/src/games/cat-pier/game/tuning.ts";

export interface Pond {
  readonly random: () => number;
  readonly now: () => number;
  readonly windowMs: number;
  readonly emit: (event: MatchEvent) => void;
  readonly fish: () => readonly Fish[];
  readonly remove: (fish: Fish) => void;
  readonly nextId: () => number;
}

const MS = 1000;
const GULL = "Gus the Gull";
const HALF_TURNS = 2;
const TAU = Math.PI * HALF_TURNS;
const HALF = 0.5;
const PAIR_SLACK_MS = 150;
const SHORT_SLACK = 1.5;
const GOOD_CAST = 0.85;
const GOOD_CAST_CHANCE = 0.4;
const SCATTER_FLOOR = 0.4;
const ARC_BASE = 1.2;
const ARC_PER_METER = 0.12;
const BOB_SWAY = 0.02;
const BOB_RATE = 300;
const DIP_DEPTH = 0.12;
const DIP_DECAY = 3;
const BITE_DEPTH = 0.22;
const FISH_BAIT_CHANCE = 0.35;
const FIGHT_DEPTH = 0.08;
const FIGHT_FLOAT = 0.05;
const FIGHT_START = 4;
const FIGHT_WIGGLE = 2;
const FIGHT_TAIL = 0.6;
const FIGHT_TAIL_RATE = 120;
const FIGHT_RIPPLE = 0.6;
const CARRY_DROP = 0.2;
const LINE_DELAY_MS = 1800;
const LAND_MARGIN = 0.3;
const EPSILON = 1e-6;
const RIPPLE_SMALL = 0.3;
const RIPPLE_MID = 0.5;
const RIPPLE_BITE = 0.6;
const MID_VALUE = 3;

interface Pending {
  readonly lane: number;
  readonly speed: number;
  readonly at: number;
}

interface Scheduled {
  readonly at: number;
  readonly cue: Cue;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerpPoint(a: Point, b: Point, k: number): Point {
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
  };
}

function ease(k: number): number {
  return (1 - Math.cos(Math.PI * k)) * HALF;
}

function catchCue(value: number): Cue {
  if (value >= BIG_VALUE) {
    return Cue.CatchBig;
  }
  return value >= MID_VALUE ? Cue.CatchMid : Cue.CatchSmall;
}

export class Pier {
  public look: Look;
  public assist = false;
  public score = 0;
  public count = 0;
  public purse: Purse = { yarn: 0, owned: [] };
  public snowballs = 0;
  public ready = false;
  public lastSpeech = 0;
  private stepNow = Step.Aim;
  private t = 0;
  private bob: Point | null = null;
  private land: Point = { x: 0, y: 0, z: 0 };
  private from: Point = { x: 0, y: 0, z: 0 };
  private short = false;
  private candidate: Fish | null = null;
  private hooked: Fish | null = null;
  private carried: Fish | null = null;
  private pending: Pending | null = null;
  private strike: [number | null, number | null] = [null, null];
  private nibbles = 0;
  private nibbleT = 0;
  private dip = 0;
  private tension = 0;
  private progress = 0;
  private onFish = true;
  private need = 1;
  private notes = new Map<number, boolean>();
  private notesEnd = 0;
  private fightBase = 0;
  private fightAngle = 0;
  private fightTarget = 0;
  private fightRetarget = 0;
  private fightStart = 0;
  private lastGull = -Infinity;
  private readonly lastLine = new Map<string, string>();
  private readonly scheduled: Scheduled[] = [];

  public constructor(
    public readonly team: Team,
    private readonly pond: Pond,
  ) {
    this.look = homeLook(team);
  }

  public get step(): Step {
    return this.stepNow;
  }

  public has(item: Item): boolean {
    return this.purse.owned.includes(item);
  }

  public buy(item: Item): void {
    this.purse = buy(this.purse, item);
    if (item === Item.Snowball) {
      this.snowballs += 1;
    }
    this.sfx(Sound.Coin);
  }

  public view(): PierView {
    return {
      team: this.team,
      step: this.stepNow,
      look: this.look,
      bob: this.bob,
      hooked: this.hooked?.id ?? 0,
      tension: clamp(this.tension, 0, 1),
      progress: clamp(this.progress, 0, 1),
      onFish: this.onFish,
      pending: this.pending?.lane ?? -1,
      score: this.score,
      count: this.count,
      yarn: this.purse.yarn,
      owned: this.purse.owned,
      ready: this.ready,
    };
  }

  public say(cue: Cue, force: boolean): void {
    const now = this.pond.now();
    if (!force && now - this.lastGull < FEEL.gullCooldownMs) {
      return;
    }
    const text = pickLine(
      GULL_LINES[cue],
      this.pond.random,
      this.lastLine.get(cue),
    );
    this.lastLine.set(cue, text);
    this.lastGull = now;
    this.lastSpeech = now;
    this.pond.emit({
      type: "say",
      team: this.team,
      speaker: GULL,
      voice: Voice.Gull,
      text,
    });
  }

  public sayLater(cue: Cue): void {
    this.scheduled.push({ at: this.pond.now() + LINE_DELAY_MS, cue });
  }

  public runScheduled(): void {
    const now = this.pond.now();
    const due = this.scheduled.filter((s) => s.at <= now);
    for (const item of due) {
      this.scheduled.splice(this.scheduled.indexOf(item), 1);
      this.say(item.cue, true);
    }
  }

  public swipe(lane: number, speed: number, at: number): void {
    if (this.stepNow !== Step.Aim && this.stepNow !== Step.Wait) {
      return;
    }
    const first = this.pending;
    if (
      first !== null &&
      first.lane !== lane &&
      Math.abs(at - first.at) <= this.pairMs()
    ) {
      this.pending = null;
      const dt = Math.abs(at - first.at);
      this.cast(dt, this.quality(dt), (speed + first.speed) * HALF);
      return;
    }
    this.pending = { lane, speed, at };
  }

  public tap(lane: number, at: number): void {
    if (this.stepNow === Step.Nibble) {
      this.lose();
      this.fail("Too early. You spooked it!", Cue.Early, null);
      this.startBack();
      return;
    }
    if (this.stepNow !== Step.Bite) {
      return;
    }
    if (lane === 0) {
      this.strike[0] = at;
    } else {
      this.strike[1] = at;
    }
    const [one, two] = this.strike;
    if (one === null || two === null) {
      return;
    }
    const dt = Math.abs(one - two);
    this.pond.emit({
      type: "pop",
      team: this.team,
      text: `strike Δ ${String(Math.round(dt))} ms`,
      quality: this.quality(dt),
    });
    if (dt > this.pond.windowMs * FEEL.strikeFactor) {
      const species = this.candidate?.species ?? null;
      this.lose();
      this.fail(
        `Strike out of sync (Δ ${String(Math.round(dt))} ms). It spat the hook.`,
        Cue.OffStrike,
        species,
      );
      this.startBack();
      return;
    }
    this.startFight();
  }

  public judge(id: number, judgement: Judgement): void {
    if (this.stepNow !== Step.Fight || this.notes.get(id) !== false) {
      return;
    }
    this.notes.set(id, true);
    if (judgement === Judgement.Miss) {
      this.tension +=
        FEEL.missTension *
        (this.has(Item.StrongLine) ? FEEL.strongLineFactor : 1);
    } else if (this.onFish) {
      this.progress += 1 / this.need;
      this.tension = Math.max(0, this.tension - FEEL.hitRelief);
    }
    this.settleFight();
  }

  public stray(): void {
    if (this.stepNow !== Step.Fight) {
      return;
    }
    this.tension += FEEL.strayTension;
    this.settleFight();
  }

  public reset(): void {
    if (this.stepNow === Step.Fight) {
      this.pond.emit({ type: "notesStop", team: this.team });
    }
    this.release(this.hooked);
    this.release(this.candidate);
    if (this.carried !== null) {
      this.pond.remove(this.carried);
    }
    this.notes = new Map();
    this.hooked = null;
    this.candidate = null;
    this.carried = null;
    this.pending = null;
    this.bob = null;
    this.stepNow = Step.Aim;
    this.tension = 0;
    this.progress = 0;
    this.onFish = true;
    this.scheduled.length = 0;
  }

  public update(dt: number): void {
    const now = this.pond.now();
    if (
      this.pending !== null &&
      now - this.pending.at > this.pairMs() + PAIR_SLACK_MS
    ) {
      const lane = this.pending.lane;
      this.pending = null;
      this.pond.emit({
        type: "pop",
        team: this.team,
        text: "NOT TOGETHER",
        quality: 0,
      });
      this.fail(
        `Only paw ${String(lane + 1)} swiped. Swipe together!`,
        Cue.Fizzle,
        null,
      );
    }
    if (
      this.stepNow === Step.Aim &&
      now - this.lastSpeech > FEEL.idleLineSeconds * MS
    ) {
      this.say(Cue.Idle, false);
    }
    switch (this.stepNow) {
      case Step.Aim:
        this.bob = null;
        break;
      case Step.Flight:
        this.updateFlight(dt);
        break;
      case Step.Wait:
        this.updateWait(dt, now);
        break;
      case Step.Nibble:
        this.updateNibble(dt);
        break;
      case Step.Bite:
        this.updateBite(dt);
        break;
      case Step.Fight:
        this.updateFight(dt, now);
        break;
      case Step.Back:
        this.updateBack(dt);
        break;
    }
  }

  private between(min: number, max: number): number {
    return min + this.pond.random() * (max - min);
  }

  private pairMs(): number {
    return Math.max(FEEL.pairFloorMs, this.pond.windowMs * FEEL.pairFactor);
  }

  private quality(dt: number): number {
    return clamp(1 - dt / (this.pond.windowMs * FEEL.qualityFactor), 0, 1);
  }

  private sfx(sound: Sound): void {
    this.pond.emit({ type: "sfx", team: this.team, sound });
  }

  private msg(text: string): void {
    this.pond.emit({ type: "msg", team: this.team, text });
  }

  private ripple(p: Point, size: number): void {
    this.pond.emit({ type: "ripple", x: p.x, z: p.z, size });
  }

  private sayFish(cue: FishCue, species: number): void {
    const kind = SPECIES[species];
    if (kind === undefined) {
      return;
    }
    const text = pickLine(
      FISH_LINES[cue],
      this.pond.random,
      this.lastLine.get(cue),
    );
    this.lastLine.set(cue, text);
    this.lastSpeech = this.pond.now();
    this.pond.emit({
      type: "say",
      team: this.team,
      speaker: kind.name,
      voice: kind.voice,
      text,
    });
  }

  private fail(text: string, cue: Cue | null, species: number | null): void {
    this.sfx(Sound.Fail);
    this.msg(text);
    if (species !== null) {
      this.sayFish(FishCue.Escape, species);
      if (cue !== null) {
        this.sayLater(cue);
      }
      return;
    }
    if (cue !== null) {
      this.say(cue, true);
    }
  }

  private release(fish: Fish | null): void {
    if (fish !== null && this.pond.fish().includes(fish)) {
      fish.scare(fish.pos);
    }
  }

  private lose(): void {
    const fish = this.candidate;
    if (fish !== null && this.pond.fish().includes(fish)) {
      fish.scare(this.land);
    }
    this.candidate = null;
  }

  private cast(dt: number, quality: number, speed: number): void {
    const aim = aimPoint(this.team, this.look);
    this.pond.emit({
      type: "pop",
      team: this.team,
      text: `cast Δ ${String(Math.round(dt))} ms`,
      quality,
    });
    if (aim === null) {
      this.fail("Look at the water to aim.", null, null);
      return;
    }
    this.lose();
    const from = cameraPosition(this.team, this.look);
    const dx = aim.x - from.x;
    const dz = aim.z - from.z;
    const want = Math.max(EPSILON, Math.hypot(dx, dz));
    const reach = FEEL.castSpan * clamp(speed / FEEL.swipeFullSpeed, 0, 1);
    const cap =
      FEEL.castFloor + reach + (this.has(Item.LongRod) ? FEEL.longRodBonus : 0);
    const distance = Math.min(want, cap);
    const scatter =
      (1 - quality) * FEEL.castScatter * this.between(SCATTER_FLOOR, 1);
    const angle = this.between(0, TAU);
    this.land = {
      x: from.x + (dx / want) * distance + Math.cos(angle) * scatter,
      y: HEIGHTS.water,
      z: from.z + (dz / want) * distance + Math.sin(angle) * scatter,
    };
    this.short = cap < want - SHORT_SLACK;
    this.from = rodTip(this.team, this.look);
    this.stepNow = Step.Flight;
    this.t = 0;
    this.sfx(Sound.Cast);
    if (quality > GOOD_CAST && this.pond.random() < GOOD_CAST_CHANCE) {
      this.say(Cue.GoodCast, false);
    }
  }

  private chooseCandidate(): Fish | null {
    const radius = this.has(Item.Lure) ? FEEL.lureBaitRadius : FEEL.baitRadius;
    const near = this.pond
      .fish()
      .filter((f) => f.free() && flatDistance(f, this.land) < radius)
      .sort((a, b) => flatDistance(a, this.land) - flatDistance(b, this.land));
    if (this.has(Item.LuckyBait)) {
      const rare = near.find(
        (f) => (SPECIES[f.species]?.value ?? 0) >= RARE_VALUE,
      );
      if (rare !== undefined) {
        return rare;
      }
    }
    return near[0] ?? null;
  }

  private splashDown(): void {
    if (!inLake(this.land, LAND_MARGIN)) {
      this.fail("The bobber is stuck in the reeds!", Cue.Shore, null);
      this.startBack();
      return;
    }
    this.ripple(this.land, RIPPLE_MID);
    this.sfx(Sound.Plop);
    this.stepNow = Step.Wait;
    this.t = 0;
    this.msg(
      this.short
        ? "Short cast. Swipe faster to throw farther."
        : "Waiting for a bite… don't tap yet!",
    );
    if (this.short) {
      this.say(Cue.Short, false);
    }
    const fish = this.chooseCandidate();
    if (fish !== null) {
      fish.lure(this.team, this.land);
      this.candidate = fish;
    }
  }

  private nibbleSeconds(): number {
    return (
      this.between(FEEL.nibbleMin, FEEL.nibbleMax) *
      (this.has(Item.Lure) ? FEEL.lureNibbleFactor : 1)
    );
  }

  private startBite(): void {
    this.stepNow = Step.Bite;
    this.t = 0;
    this.strike = [null, null];
    this.sfx(Sound.Bite);
    this.ripple(this.land, RIPPLE_BITE);
    this.msg("BITE! Both paws tap NOW!");
  }

  private schedule(kind: Species): Note[] {
    const notes: Note[] = [];
    let lane = this.pond.random() < HALF ? 0 : 1;
    let at = this.pond.now() + FEEL.noteLeadMs;
    const total = kind.notes * FEEL.noteRounds;
    for (let i = 0; i < total; i++) {
      if (i > 0 && i % FEEL.doubleEvery === FEEL.doubleEvery - 1) {
        notes.push(
          { id: this.pond.nextId(), lane: 0, at },
          { id: this.pond.nextId(), lane: 1, at },
        );
        at += kind.tempoMs * FEEL.doubleGapFactor;
      } else {
        notes.push({ id: this.pond.nextId(), lane, at });
        lane = 1 - lane;
        at += kind.tempoMs;
      }
    }
    this.notesEnd = at + FEEL.noteEndGraceMs;
    return notes;
  }

  private startFight(): void {
    const fish = this.candidate;
    const kind = fish === null ? undefined : SPECIES[fish.species];
    if (fish === null || kind === undefined) {
      this.startBack();
      return;
    }
    const cat = catPosition(this.team);
    this.hooked = fish;
    fish.hook();
    this.stepNow = Step.Fight;
    this.tension = 0;
    this.progress = 0;
    this.onFish = true;
    this.need = kind.notes;
    this.fightBase = Math.atan2(-(fish.x - cat.x), -(fish.z - cat.z));
    this.fightAngle = 0;
    this.fightTarget = this.between(-HALF, HALF);
    this.fightRetarget = this.between(
      FEEL.fightRetargetMin,
      FEEL.fightRetargetMax,
    );
    this.fightStart = Math.max(FIGHT_START, flatDistance(fish, cat));
    this.sfx(Sound.Hooked);
    this.say(Cue.Hooked, true);
    this.msg(
      `${kind.name} hooked! Paws: tap the beat. Eyes: keep it in the circle!`,
    );
    const notes = this.schedule(kind);
    this.notes = new Map(notes.map((n) => [n.id, false]));
    this.pond.emit({ type: "notes", team: this.team, notes });
  }

  private settleFight(): void {
    if (this.tension >= 1) {
      this.snap();
    } else if (this.progress >= 1 - EPSILON) {
      this.landFish();
    }
  }

  private stopNotes(): void {
    this.notes = new Map();
    this.pond.emit({ type: "notesStop", team: this.team });
  }

  private snap(): void {
    const fish = this.hooked;
    this.stopNotes();
    this.sfx(Sound.Snap);
    this.release(fish);
    this.hooked = null;
    this.candidate = null;
    this.fail("Snap! The line broke.", Cue.Snap, fish?.species ?? null);
    this.startBack();
  }

  private landFish(): void {
    const fish = this.hooked;
    const kind = fish === null ? undefined : SPECIES[fish.species];
    this.stopNotes();
    if (fish === null || kind === undefined) {
      this.startBack();
      return;
    }
    this.score += kind.value;
    this.count += 1;
    this.purse = {
      yarn: this.purse.yarn + kind.value,
      owned: this.purse.owned,
    };
    fish.carry();
    this.carried = fish;
    this.hooked = null;
    this.candidate = null;
    this.sfx(Sound.Catch);
    this.msg(`Caught a ${kind.name}! +${String(kind.value)} 🧶`);
    this.pond.emit({
      type: "caught",
      team: this.team,
      species: fish.species,
      value: kind.value,
    });
    this.say(catchCue(kind.value), true);
    this.startBack();
  }

  private startBack(): void {
    this.stepNow = Step.Back;
    this.t = 0;
    this.from = this.bob ?? rodTip(this.team, this.look);
    this.pending = null;
  }

  private updateFlight(dt: number): void {
    this.t += dt / FEEL.flightSeconds;
    const k = Math.min(1, this.t);
    const p = lerpPoint(this.from, this.land, k);
    const arc =
      Math.sin(Math.PI * k) *
      (ARC_BASE + flatDistance(this.from, this.land) * ARC_PER_METER);
    this.bob = { x: p.x, y: p.y + arc, z: p.z };
    if (this.t >= 1) {
      this.splashDown();
    }
  }

  private updateWait(dt: number, now: number): void {
    const before = this.t;
    this.t += dt;
    this.bob = {
      x: this.land.x,
      y: HEIGHTS.water + Math.sin(now / BOB_RATE) * BOB_SWAY,
      z: this.land.z,
    };
    const fish = this.candidate;
    if (fish !== null && fish.mode !== Mode.Bait) {
      this.candidate = null;
      return;
    }
    if (fish !== null && flatDistance(fish, this.land) < FEEL.biteDistance) {
      this.stepNow = Step.Nibble;
      this.nibbles = 1 + Math.floor(this.pond.random() * FEEL.maxNibbles);
      this.nibbleT = this.nibbleSeconds();
      if (this.pond.random() < FISH_BAIT_CHANCE) {
        this.sayFish(FishCue.Bait, fish.species);
      }
      return;
    }
    if (
      fish === null &&
      before < FEEL.noBiteHintSeconds &&
      this.t >= FEEL.noBiteHintSeconds
    ) {
      this.msg("Nothing bites here. Cast near jumping fish!");
      this.say(Cue.NoBite, false);
    }
  }

  private updateNibble(dt: number): void {
    this.nibbleT -= dt;
    this.dip = Math.max(0, this.dip - dt * DIP_DECAY);
    this.bob = {
      x: this.land.x,
      y: HEIGHTS.water - this.dip * DIP_DEPTH,
      z: this.land.z,
    };
    if (this.nibbleT > 0) {
      return;
    }
    this.nibbles -= 1;
    if (this.nibbles > 0) {
      this.nibbleT = this.nibbleSeconds();
      this.dip = 1;
      this.sfx(Sound.Nibble);
      this.ripple(this.land, RIPPLE_SMALL);
      return;
    }
    this.startBite();
  }

  private updateBite(dt: number): void {
    this.t += dt;
    this.bob = {
      x: this.land.x,
      y: HEIGHTS.water - BITE_DEPTH,
      z: this.land.z,
    };
    if (this.t <= FEEL.biteSeconds + this.pond.windowMs / MS) {
      return;
    }
    const one = this.strike[0] !== null || this.strike[1] !== null;
    this.lose();
    if (one) {
      this.fail("Only one paw struck. Too slow together!", Cue.OffStrike, null);
    } else {
      this.fail("Too slow. It stole the bait!", Cue.Stolen, null);
    }
    this.startBack();
  }

  private updateFight(dt: number, now: number): void {
    const fish = this.hooked;
    const kind = fish === null ? undefined : SPECIES[fish.species];
    if (fish === null || kind === undefined) {
      this.startBack();
      return;
    }
    this.fightRetarget -= dt;
    if (this.fightRetarget <= 0) {
      this.fightRetarget = this.between(
        FEEL.fightRetargetMin,
        FEEL.fightRetargetMax,
      );
      this.fightTarget = this.between(-FEEL.fightSway, FEEL.fightSway);
    }
    this.fightAngle +=
      clamp(this.fightTarget - this.fightAngle, -1, 1) *
      kind.wiggle *
      FIGHT_WIGGLE *
      dt;
    const cat = catPosition(this.team);
    const distance =
      this.fightStart +
      (FEEL.fightMinDistance - this.fightStart) * clamp(this.progress, 0, 1);
    const yaw = this.fightBase + this.fightAngle;
    const at = {
      x: cat.x - Math.sin(yaw) * distance,
      y: HEIGHTS.water - FIGHT_DEPTH,
      z: cat.z - Math.cos(yaw) * distance,
    };
    fish.place(
      at,
      yaw + Math.PI + Math.sin(now / FIGHT_TAIL_RATE) * FIGHT_TAIL,
    );
    if (this.pond.random() < dt * FIGHT_RIPPLE) {
      this.ripple(at, RIPPLE_MID);
    }
    this.bob = { x: at.x, y: HEIGHTS.water + FIGHT_FLOAT, z: at.z };
    const was = this.onFish;
    this.onFish =
      this.assist || angleTo(this.team, this.look, at) < FEEL.trackAngle;
    if (this.onFish) {
      this.tension = Math.max(0, this.tension - FEEL.trackRelief * dt);
    } else {
      this.tension += FEEL.lostTensionPerSecond * dt;
    }
    if (was && !this.onFish) {
      this.say(Cue.Lost, false);
    }
    if (this.tension >= 1) {
      this.snap();
      return;
    }
    if (now > this.notesEnd) {
      this.stopNotes();
      this.release(fish);
      this.hooked = null;
      this.candidate = null;
      this.fail("It tired you out and slipped away.", Cue.Escape, fish.species);
      this.startBack();
    }
  }

  private updateBack(dt: number): void {
    this.t += dt / FEEL.backSeconds;
    const k = Math.min(1, this.t);
    const bob = lerpPoint(this.from, rodTip(this.team, this.look), ease(k));
    this.bob = bob;
    const carried = this.carried;
    if (carried !== null) {
      carried.place({ x: bob.x, y: bob.y - CARRY_DROP, z: bob.z }, carried.yaw);
    }
    if (k < 1) {
      return;
    }
    if (carried !== null) {
      this.pond.remove(carried);
    }
    this.carried = null;
    this.bob = null;
    this.stepNow = Step.Aim;
    this.tension = 0;
    this.progress = 0;
    this.onFish = true;
  }
}
