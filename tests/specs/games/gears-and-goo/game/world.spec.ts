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
  World,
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
