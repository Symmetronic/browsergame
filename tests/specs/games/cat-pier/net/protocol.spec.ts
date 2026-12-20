import { BARE, Cosmetic, Slot } from "#/src/games/cat-pier/game/cosmetics.ts";
import {
  Judgement,
  Phase,
  Sound,
  Step,
  type Snapshot,
} from "#/src/games/cat-pier/game/events.ts";
import { Item } from "#/src/games/cat-pier/game/shop.ts";
import { Team } from "#/src/games/cat-pier/game/tuning.ts";
import {
  decodeGuest,
  decodeHost,
  encodeGuest,
  encodeHost,
} from "#/src/games/cat-pier/net/protocol.ts";
import { Role } from "#/src/games/cat-pier/session/roles.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const PRECISION = 1e-3;
const CENTIMETER = 1e-2;
const FISH_IN_LAKE = 18;
const SNAPSHOT_BUDGET = 400;
const ROUND = 2;
const TIME_LEFT = 61.23456;
const SCORE = 9;
const FISH_ID = 4;
const X = -3.14159;
const Z = -12.5;

const SNAPSHOT: Snapshot = {
  phase: Phase.Fishing,
  round: ROUND,
  timeLeft: TIME_LEFT,
  piers: [
    {
      team: Team.Red,
      step: Step.Fight,
      look: { yaw: X, pitch: -PRECISION },
      bob: { x: X, y: 0, z: Z },
      hooked: FISH_ID,
      tension: PRECISION,
      progress: 1,
      onFish: true,
      pending: -1,
      score: SCORE,
      count: 1,
      yarn: SCORE,
      owned: [Item.Lure],
      ready: false,
    },
  ],
  fish: [
    {
      id: FISH_ID,
      species: 1,
      x: X,
      y: 0,
      z: Z,
      yaw: X,
      pitch: 0,
      hooked: true,
    },
  ],
};

describe("cat pier protocol", () => {
  it("round-trips snapshots with rounded numbers", () => {
    const message = decodeHost(
      encodeHost({ type: "snapshot", snapshot: SNAPSHOT, withFish: true }),
    );
    assert.ok(message?.type === "snapshot");
    const [pier] = message.snapshot.piers;
    const [fish] = message.snapshot.fish;
    assert.equal(message.snapshot.phase, Phase.Fishing);
    assert.ok(Math.abs(message.snapshot.timeLeft - TIME_LEFT) < CENTIMETER);
    assert.equal(pier?.step, Step.Fight);
    assert.deepEqual(pier.owned, [Item.Lure]);
    assert.ok(Math.abs((pier.bob?.x ?? 0) - X) < CENTIMETER);
    assert.ok(Math.abs(pier.look.yaw - X) < PRECISION);
    assert.equal(fish?.hooked, true);
    assert.ok(Math.abs(fish.z - Z) < CENTIMETER);
  });

  it("sends fish only when asked and stays small with a full lake", () => {
    const [fish] = SNAPSHOT.fish;
    assert.ok(fish);
    const full: Snapshot = {
      ...SNAPSHOT,
      piers: [...SNAPSHOT.piers, ...SNAPSHOT.piers],
      fish: Array.from({ length: FISH_IN_LAKE }, (_, id) => ({ ...fish, id })),
    };
    const withFish = encodeHost({
      type: "snapshot",
      snapshot: full,
      withFish: true,
    });
    const without = decodeHost(
      encodeHost({ type: "snapshot", snapshot: full, withFish: false }),
    );
    assert.ok(withFish.length < SNAPSHOT_BUDGET);
    assert.ok(without?.type === "snapshot");
    assert.equal(without.withFish, false);
    assert.deepEqual(without.snapshot.fish, []);
    assert.equal(without.snapshot.piers.length, full.piers.length);
  });

  it("round-trips events and lobby state", () => {
    const event = decodeHost(
      encodeHost({
        type: "event",
        event: { type: "sfx", team: null, sound: Sound.Catch },
      }),
    );
    assert.deepEqual(event, {
      type: "event",
      event: { type: "sfx", team: null, sound: Sound.Catch },
    });
    const lobby = decodeHost(
      encodeHost({
        type: "lobby",
        lobby: {
          seats: [{ slot: 1, team: Team.Blue, roles: [Role.Eyes] }],
          outfits: [
            { slot: 1, outfit: { ...BARE, [Slot.Hat]: Cosmetic.Crown } },
          ],
          playing: true,
        },
      }),
    );
    assert.ok(lobby?.type === "lobby");
    assert.equal(lobby.lobby.seats[0]?.team, Team.Blue);
    assert.equal(lobby.lobby.outfits[0]?.outfit.hat, Cosmetic.Crown);
  });

  it("decodes guest inputs and rejects junk", () => {
    assert.deepEqual(
      decodeGuest(
        encodeGuest({ type: "judge", id: FISH_ID, judgement: Judgement.Hit }),
      ),
      { type: "judge", id: FISH_ID, judgement: Judgement.Hit },
    );
    assert.deepEqual(
      decodeGuest(encodeGuest({ type: "seat", team: Team.Red, role: null })),
      { type: "seat", team: Team.Red, role: null },
    );
    const junk = new TextEncoder();
    assert.equal(decodeGuest(junk.encode("{")), null);
    assert.equal(
      decodeGuest(junk.encode('{"type":"buy","item":"whale"}')),
      null,
    );
    assert.equal(decodeHost(junk.encode('{"type":"pong","id":"x"}')), null);
  });
});
