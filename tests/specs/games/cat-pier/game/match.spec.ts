import {
  Judgement,
  Phase,
  Step,
  type MatchEvent,
  type Note,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import {
  cameraPosition,
  homeLook,
  type Look,
  type Point,
} from "#/src/games/cat-pier/game/lake.ts";
import { Match } from "#/src/games/cat-pier/game/match.ts";
import { Item, offer } from "#/src/games/cat-pier/game/shop.ts";
import {
  FEEL,
  HEIGHTS,
  MATCH,
  Team,
} from "#/src/games/cat-pier/game/tuning.ts";
import { ManualClock } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAME_MS = 50;
const MS = 1000;
const SEED = 7;
const AIM_STEPS = 4;
const STRONG_SWIPE = 3;
const ATTEMPTS = 12;
const WAIT_FRAMES = 400;
const HASH_A = 0x6d2b79f5;
const HASH_B = 15;
const HASH_C = 7;
const HASH_D = 61;
const HASH_E = 14;
const UINT = 4294967296;
const MAX_NEAR = 14;
const TWICE = 2;
const SECOND_ROUND = 2;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + HASH_A) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> HASH_B), t | 1);
    t ^= t + Math.imul(t ^ (t >>> HASH_C), t | HASH_D);
    return ((t ^ (t >>> HASH_E)) >>> 0) / UINT;
  };
}

interface Rig {
  readonly clock: ManualClock;
  readonly match: Match;
  readonly events: MatchEvent[];
  readonly frame: (frames?: number) => void;
  readonly snapshot: () => Snapshot;
}

function rig(teams: readonly Team[]): Rig {
  const clock = new ManualClock();
  const events: MatchEvent[] = [];
  const match = new Match({
    teams,
    random: seeded(SEED),
    now: clock.now,
    emit: (event) => {
      events.push(event);
    },
  });
  return {
    clock,
    match,
    events,
    frame: (frames = 1) => {
      for (let i = 0; i < frames; i++) {
        clock.advance(FRAME_MS);
        match.update(FRAME_MS / MS);
      }
    },
    snapshot: () => match.snapshot(),
  };
}

function aimAt(team: Team, target: Point): Look {
  let look = homeLook(team);
  for (let i = 0; i < AIM_STEPS; i++) {
    const cam = cameraPosition(team, look);
    const dx = target.x - cam.x;
    const dz = target.z - cam.z;
    look = {
      yaw: Math.atan2(-dx, -dz),
      pitch: -Math.atan2(cam.y - HEIGHTS.water, Math.hypot(dx, dz)),
    };
  }
  return look;
}

function step(r: Rig, team: Team): Step | undefined {
  return r.snapshot().piers.find((p) => p.team === team)?.step;
}

function untilFishing(r: Rig): void {
  while (r.match.phase !== Phase.Fishing) {
    r.frame();
  }
}

function hookFish(r: Rig, team: Team): readonly Note[] {
  r.match.setAssist(team, true);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const pier = homeLook(team);
    const cam = cameraPosition(team, pier);
    const near = r
      .snapshot()
      .fish.filter((f) => Math.hypot(f.x - cam.x, f.z - cam.z) < MAX_NEAR)
      .sort(
        (a, b) =>
          Math.hypot(a.x - cam.x, a.z - cam.z) -
          Math.hypot(b.x - cam.x, b.z - cam.z),
      );
    const target = near[attempt % Math.max(1, near.length)];
    if (target !== undefined) {
      r.match.setLook(team, aimAt(team, target));
    }
    const at = r.clock.now();
    r.match.swipe(team, 0, STRONG_SWIPE, at);
    r.match.swipe(team, 1, STRONG_SWIPE, at);
    for (let i = 0; i < WAIT_FRAMES && step(r, team) !== Step.Bite; i++) {
      r.frame();
      if (step(r, team) === Step.Aim) {
        break;
      }
    }
    if (step(r, team) === Step.Bite) {
      const from = r.events.length;
      r.match.tap(team, 0, r.clock.now());
      r.match.tap(team, 1, r.clock.now());
      const notes = r.events.slice(from).find((e) => e.type === "notes");
      assert.ok(notes?.type === "notes");
      return notes.notes;
    }
    while (step(r, team) !== Step.Aim && step(r, team) !== Step.Wait) {
      r.frame();
    }
  }
  throw new Error("no fish bit");
}

describe("cat pier match", () => {
  it("counts down, then lets a team cast, hook and land a fish", () => {
    const r = rig([Team.Red]);
    assert.equal(r.match.phase, Phase.Countdown);
    untilFishing(r);
    const notes = hookFish(r, Team.Red);
    assert.equal(step(r, Team.Red), Step.Fight);
    for (const note of notes) {
      r.match.judge(Team.Red, note.id, Judgement.Hit);
    }
    const pier = r.snapshot().piers[0];
    assert.ok(pier !== undefined && pier.score > 0);
    assert.equal(pier.yarn, pier.score);
    assert.ok(r.events.some((e) => e.type === "caught"));
  });

  it("snaps the line when too many notes are missed", () => {
    const r = rig([Team.Red]);
    untilFishing(r);
    const notes = hookFish(r, Team.Red);
    for (const note of notes) {
      r.match.judge(Team.Red, note.id, Judgement.Miss);
    }
    assert.equal(step(r, Team.Red), Step.Back);
    assert.equal(r.snapshot().piers[0]?.score, 0);
  });

  it("needs both paws to swipe together", () => {
    const r = rig([Team.Red]);
    untilFishing(r);
    r.match.swipe(Team.Red, 0, STRONG_SWIPE, r.clock.now());
    r.frame((FEEL.pairFloorMs * TWICE) / FRAME_MS);
    assert.equal(step(r, Team.Red), Step.Aim);
    assert.ok(
      r.events.some((e) => e.type === "pop" && e.text === "NOT TOGETHER"),
    );
  });

  it("opens the shop between rounds and throws snowballs at the rival", () => {
    const r = rig([Team.Red, Team.Blue]);
    untilFishing(r);
    const notes = hookFish(r, Team.Red);
    for (const note of notes) {
      r.match.judge(Team.Red, note.id, Judgement.Hit);
    }
    assert.equal(r.match.buy(Team.Red, Item.SantaHat), false);
    r.frame((MATCH.roundSeconds * MS) / FRAME_MS + 1);
    assert.equal(r.match.phase, Phase.Shop);
    const before = r.snapshot().piers[0];
    assert.ok(before !== undefined);
    const bought = r.match.buy(Team.Red, Item.Snowball);
    assert.equal(bought, before.yarn >= offer(Item.Snowball).price);
    r.match.setReady(Team.Red, true);
    r.match.setReady(Team.Blue, true);
    r.events.length = 0;
    r.frame();
    assert.equal(r.match.phase, Phase.Countdown);
    assert.equal(r.match.round, SECOND_ROUND);
    untilFishing(r);
    const snow = r.events.find((e) => e.type === "snow");
    assert.equal(
      snow?.type === "snow" ? snow.team : null,
      bought ? Team.Blue : null,
    );
    assert.equal(r.snapshot().piers[0]?.score, before.score);
  });

  it("ends after the last round", () => {
    const r = rig([Team.Blue]);
    for (let round = 1; round <= MATCH.rounds; round++) {
      untilFishing(r);
      r.frame((MATCH.roundSeconds * MS) / FRAME_MS + 1);
      if (round < MATCH.rounds) {
        r.match.setReady(Team.Blue, true);
        r.frame();
      }
    }
    assert.equal(r.match.phase, Phase.Over);
    assert.equal(r.match.offered(Item.Snowball), false);
  });
});
