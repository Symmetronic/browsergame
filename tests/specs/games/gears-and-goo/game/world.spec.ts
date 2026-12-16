import { Bot, Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import { Site } from "#/src/games/gears-and-goo/game/map.ts";
import {
  Card,
  ECONOMY,
  Role,
  Style,
} from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  NEUTRAL,
  TICKS_PER_SECOND,
  WAVE_TICKS,
  World,
  armySize,
  unitCap,
} from "#/src/games/gears-and-goo/game/world.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 7;
const LIMIT = { seconds: 2400, production: 10 } as const;

function duel(): World {
  return new World([{ team: 0 }, { team: 1 }], SEED);
}

function hq(world: World, seat: number): number {
  return (
    world.bases.find(
      (base) => base.spec.site === Site.Hq && base.owner === seat,
    )?.id ?? -1
  );
}

function run(world: World, seconds: number): void {
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
    world.step();
  }
}

function play(seed: number): World {
  const world = new World([{ team: 0 }, { team: 1 }], seed);
  const bots = [
    new Bot(0, Difficulty.Hard, seed),
    new Bot(1, Difficulty.Easy, seed + 1),
  ];
  while (world.outcome === null && world.time < LIMIT.seconds) {
    for (const [seat, bot] of bots.entries()) {
      for (const order of bot.think(world)) {
        world.perform(seat, order);
      }
    }
    world.step();
  }
  return world;
}

describe("gears-and-goo world", () => {
  it("gives every seat an HQ with a free tower and neutral bases with garrisons", () => {
    const world = duel();
    for (const seat of [0, 1]) {
      const base = world.bases[hq(world, seat)];
      assert.ok(base?.tower === true);
    }
    const neutral = world.bases.filter((base) => base.owner === NEUTRAL);
    assert.ok(neutral.length > 0);
    assert.ok(world.units.every((unit) => unit.owner === NEUTRAL));
  });

  it("produces nothing until a base picks a style", () => {
    const world = duel();
    run(world, LIMIT.production);
    assert.equal(world.units.filter((unit) => unit.owner === 0).length, 0);
    assert.ok(
      world.perform(0, {
        type: Command.Specialize,
        base: hq(world, 0),
        style: Style.Goo,
      }),
    );
    run(world, LIMIT.production);
    assert.ok(world.units.filter((unit) => unit.owner === 0).length > 0);
  });

  it("charges ore and rejects orders for bases of other players", () => {
    const world = duel();
    const base = hq(world, 0);
    const ore = world.players[0]?.ore ?? 0;
    assert.equal(
      world.perform(1, { type: Command.Specialize, base, style: Style.Gears }),
      false,
    );
    assert.ok(
      world.perform(0, { type: Command.Specialize, base, style: Style.Gears }),
    );
    assert.equal(world.players[0]?.ore, ore - ECONOMY.specialize);
    assert.equal(
      world.perform(0, { type: Command.Specialize, base, style: Style.Goo }),
      false,
    );
    assert.ok(
      world.perform(0, { type: Command.SetRole, base, role: Role.Tank }),
    );
    assert.equal(world.bases[base]?.role, Role.Tank);
    assert.equal(
      world.perform(0, { type: Command.Research, card: Card.TurretGrid }),
      false,
    );
  });

  it("keeps units at home until the wave, then sends them together", () => {
    const world = duel();
    const base = hq(world, 0);
    world.perform(0, { type: Command.Specialize, base, style: Style.Goo });
    while (world.waveIn() > 1) {
      world.step();
    }
    const mine = (): typeof world.units =>
      world.units.filter((unit) => unit.owner === 0);
    assert.ok(mine().length > 0);
    assert.ok(mine().every((unit) => unit.goal === null));
    world.step();
    assert.equal(world.wave, 1);
    assert.equal(world.waveIn(), WAVE_TICKS);
    assert.ok(mine().some((unit) => unit.goal !== null));
  });

  it("sends each wave along the lane the player picked", () => {
    const world = duel();
    const base = hq(world, 0);
    const lanes = world.layout.neighbors[base] ?? [];
    const toward = lanes.at(-1) ?? -1;
    world.perform(0, { type: Command.Specialize, base, style: Style.Goo });
    assert.equal(
      world.perform(0, { type: Command.Route, base, toward: hq(world, 1) }),
      false,
    );
    assert.ok(world.perform(0, { type: Command.Route, base, toward }));
    while (world.wave === 0) {
      world.step();
    }
    const sent = world.units.filter(
      (unit) => unit.owner === 0 && unit.goal !== null,
    );
    assert.ok(sent.length > 0);
    assert.ok(sent.every((unit) => unit.goal === toward));
    assert.ok(world.perform(0, { type: Command.Route, base, toward: null }));
    assert.equal(world.bases[base]?.lane, null);
  });

  it("fits more Goo than Gears units into the army cap", () => {
    assert.ok(armySize(Style.Goo) < armySize(Style.Gears));
    const world = duel();
    const base = hq(world, 0);
    const player = world.players[0];
    assert.ok(player !== undefined);
    player.earn(ECONOMY.tower * LIMIT.production);
    player.learn(Card.BroodSurge);
    world.perform(0, { type: Command.Specialize, base, style: Style.Goo });
    while (world.bases[base]?.level !== ECONOMY.maxLevel) {
      world.perform(0, { type: Command.Upgrade, base });
    }
    while (world.waveIn() > 1) {
      world.step();
    }
    assert.ok(player.units > unitCap(player.bases));
    assert.ok(player.army < unitCap(player.bases) + 1);
  });

  it("plays a bot match to a single winning team", () => {
    const world = play(SEED);
    assert.ok(world.outcome !== null);
    assert.ok([0, 1].includes(world.outcome.winner));
    const loser = world.players[1 - world.outcome.winner];
    assert.equal(loser?.alive, false);
    assert.equal(
      world.bases.filter((base) => base.owner === loser.seat).length,
      0,
    );
  });

  it("plays out the same way for the same seed", () => {
    const first = play(SEED + 1);
    const second = play(SEED + 1);
    assert.equal(first.tick, second.tick);
    assert.deepEqual(first.outcome, second.outcome);
  });
});
