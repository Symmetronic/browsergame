import { Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import { Card, Role, Style } from "#/src/games/gears-and-goo/game/rules.ts";
import {
  Command,
  World,
  type Order,
} from "#/src/games/gears-and-goo/game/world.ts";
import {
  Mode,
  Topic,
  capture,
  decode,
  encode,
  type Lineup,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 99;
const STEPS = 400;
const POSITION_ERROR = 0.07;
const FRACTION_ERROR = 0.003;

const LINEUP: Lineup = {
  mode: Mode.Duel,
  entrants: [
    { name: "Ada", slot: 0, difficulty: Difficulty.Normal, team: 0 },
    { name: "Hard bot", slot: null, difficulty: Difficulty.Hard, team: 1 },
    { name: "Zoë ✨", slot: 1 + 1, difficulty: Difficulty.Easy, team: 0 },
  ],
};

describe("gears-and-goo protocol", () => {
  it("round-trips lineups and match starts", () => {
    assert.deepEqual(decode(encode({ type: Topic.Lineup, lineup: LINEUP })), {
      type: Topic.Lineup,
      lineup: LINEUP,
    });
    assert.deepEqual(
      decode(encode({ type: Topic.Start, lineup: LINEUP, seed: SEED })),
      {
        type: Topic.Start,
        lineup: LINEUP,
        seed: SEED,
      },
    );
  });

  it("round-trips every order", () => {
    const orders: Order[] = [
      { type: Command.Specialize, base: 1 + 1, style: Style.Goo },
      { type: Command.SetRole, base: 1, role: Role.Tank },
      { type: Command.Upgrade, base: 0 },
      { type: Command.Tower, base: 1 + 1 + 1 },
      { type: Command.Research, card: Card.HiveMind },
      { type: Command.Route, base: 1 + 1, toward: 1 },
      { type: Command.Route, base: 1, toward: null },
    ];
    for (const order of orders) {
      assert.deepEqual(decode(encode({ type: Topic.Order, order })), {
        type: Topic.Order,
        order,
      });
    }
  });

  it("round-trips a picture of a running world closely", () => {
    const world = new World([{ team: 0 }, { team: 1 }], SEED);
    world.perform(0, {
      type: Command.Specialize,
      base: world.bases.findIndex((base) => base.owner === 0),
      style: Style.Gears,
    });
    world.players[0]?.learn(Card.PlatedHulls);
    const home = world.bases.findIndex((base) => base.owner === 0);
    world.perform(0, {
      type: Command.Route,
      base: home,
      toward: world.layout.neighbors[home]?.[0] ?? null,
    });
    for (let step = 0; step < STEPS; step += 1) {
      world.step();
    }
    const picture = capture(world);
    const message = decode(encode({ type: Topic.Picture, picture }));
    assert.ok(message.type === Topic.Picture);
    const copy = message.picture;
    assert.equal(copy.tick, picture.tick);
    assert.equal(copy.winner, picture.winner);
    assert.equal(copy.wave, picture.wave);
    assert.equal(copy.waveIn, picture.waveIn);
    assert.deepEqual(copy.players, picture.players);
    assert.equal(copy.units.length, picture.units.length);
    for (const [index, unit] of picture.units.entries()) {
      const other = copy.units[index];
      assert.ok(other !== undefined);
      assert.equal(other.id, unit.id);
      assert.equal(other.kind, unit.kind);
      assert.equal(other.owner, unit.owner);
      assert.ok(Math.abs(other.x - unit.x) < POSITION_ERROR);
      assert.ok(Math.abs(other.y - unit.y) < POSITION_ERROR);
      assert.ok(Math.abs(other.health - unit.health) < FRACTION_ERROR);
      assert.equal(other.face, unit.face);
      assert.equal(other.shots, unit.shots);
    }
    for (const [index, base] of picture.bases.entries()) {
      const other = copy.bases[index];
      assert.equal(other?.owner, base.owner);
      assert.equal(other.style, base.style);
      assert.equal(other.role, base.role);
      assert.equal(other.level, base.level);
      assert.equal(other.tower > 0, base.tower > 0);
      assert.equal(other.lane, base.lane);
    }
  });
});
