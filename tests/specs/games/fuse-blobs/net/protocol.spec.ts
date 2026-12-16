import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import * as Protocol from "#/src/games/fuse-blobs/net/protocol.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 5;

const PLAYERS = 8;

const TICK = 123_456;

const SEQUENCE = 42;

const ROUND = 3;

const FIRST_SAMPLE = 900;

const TRUNCATED = 20;

const COMPRESSION = 4;

const PRECISION = 1e-3;

function snapshotOf(round: Round.State): Protocol.Snapshot {
  return {
    type: "snapshot",
    tick: TICK,
    round: ROUND,
    ack: SEQUENCE,
    phase: Match.Phase.Playing,
    phaseTick: SEQUENCE,
    roundTick: round.tick,
    closed: round.closed,
    roundWinner: null,
    scores: Array.from(
      { length: Arena.MAX_PLAYERS },
      (_, slot) => slot % ROUND,
    ),
    players: round.players,
    bombs: round.bombs,
    blasts: round.blasts,
    tiles: { kind: "full", tiles: round.tiles },
  };
}

function busyRound(): Round.State {
  const layout = Arena.create(Arena.Id.Portals, PLAYERS, SEED);
  const slots = Array.from({ length: PLAYERS }, (_, slot) => slot);
  const state = Round.create(layout, slots, SEED);
  return Round.step(
    state,
    new Map(
      slots.map((slot) => [
        slot,
        {
          direction: Arena.DIRECTIONS[slot % Arena.DIRECTIONS.length] ?? null,
          bomb: true,
        },
      ]),
    ),
  );
}

describe("protocol", () => {
  it("restores a snapshot from its bytes, positions to a thousandth of a tile", () => {
    const round = busyRound();
    const snapshot = snapshotOf(round);

    const decoded = Protocol.decodeHost(Protocol.encodeSnapshot(snapshot));

    assert.ok(decoded?.type === "snapshot");
    const restored = decoded;
    assert.deepEqual(
      { ...restored, players: [] },
      { ...snapshot, players: [] },
    );
    restored.players.forEach((player, index) => {
      const original = snapshot.players[index];
      assert.ok(original);
      assert.ok(Math.abs(player.x - original.x) < PRECISION);
      assert.deepEqual({ ...player, x: 0, y: 0 }, { ...original, x: 0, y: 0 });
    });
  });

  it("packs a busy eight-player snapshot into a few hundred bytes", () => {
    const round = busyRound();
    const changes = { kind: "changes", changes: [] } as const;

    const bytes = Protocol.encodeSnapshot({
      ...snapshotOf(round),
      tiles: changes,
    });

    assert.ok(
      bytes.length < JSON.stringify(snapshotOf(round)).length / COMPRESSION,
    );
  });

  it("restores tile changes and empty tile updates", () => {
    const round = busyRound();
    for (const tiles of [
      { kind: "none" },
      {
        kind: "changes",
        changes: [[SEQUENCE, Arena.Tile.SpeedUp] as const],
      },
    ] as const) {
      const snapshot = { ...snapshotOf(round), tiles };

      const decoded = Protocol.decodeHost(Protocol.encodeSnapshot(snapshot));

      assert.ok(decoded?.type === "snapshot");
      assert.deepEqual(decoded.tiles, tiles);
    }
  });

  it("restores the inputs a guest sends", () => {
    const inputs: Protocol.Inputs = {
      type: "inputs",
      ack: TICK,
      first: FIRST_SAMPLE,
      samples: [
        { direction: null, bomb: false },
        { direction: Arena.Direction.Left, bomb: true },
        { direction: Arena.Direction.Down, bomb: false },
      ],
    };

    const decoded = Protocol.decodeGuest(Protocol.encodeInputs(inputs));

    assert.deepEqual(decoded, inputs);
  });

  it("restores every control message", () => {
    let setup = Setup.addBot(
      Setup.create([{ slot: 0, name: "Ana" }]),
      Bot.Difficulty.Hard,
    );
    setup = Setup.setArena(setup, Arena.Id.Ice);
    const layout = Protocol.layoutData(
      Arena.create(Arena.Id.Portals, PLAYERS, SEED),
    );
    const messages: Protocol.HostControl[] = [
      { type: "setup", setup, playing: true },
      { type: "round", round: ROUND, layout },
      { type: "emote", slot: 1, emote: 1 },
    ];

    for (const message of messages) {
      assert.deepEqual(
        Protocol.decodeHost(Protocol.encodeControl(message)),
        message,
      );
    }
    assert.deepEqual(
      Protocol.decodeGuest(Protocol.encodeControl({ type: "emote", emote: 2 })),
      { type: "emote", emote: 2 },
    );
  });

  it("restores a round's layout including ice and portals", () => {
    const layout = Arena.create(Arena.Id.Portals, PLAYERS, SEED);

    const restored = Protocol.layoutFrom(
      Protocol.layoutData(layout),
      layout.tiles,
    );

    assert.deepEqual({ ...restored, spawns: [] }, { ...layout, spawns: [] });
  });

  it("rejects malformed, unknown or hostile messages", () => {
    const encoder = new TextEncoder();
    const control = (json: string): Uint8Array =>
      Uint8Array.of(1, ...encoder.encode(json));
    const garbage = [
      new Uint8Array([]),
      Uint8Array.of(1, 0, 0),
      Uint8Array.of(SEQUENCE),
      Protocol.encodeSnapshot(snapshotOf(busyRound())).slice(0, TRUNCATED),
      control(`{"type":"emote","slot":${String(PLAYERS)},"emote":99}`),
      control('{"type":"emote","emote":99}'),
      control('{"type":"teleport"}'),
      control("not json"),
    ];

    for (const data of garbage) {
      assert.equal(Protocol.decodeHost(data), null);
      assert.equal(Protocol.decodeGuest(data), null);
    }
  });

  it("cleans names in the setup the host sends", () => {
    const setup = Setup.create([
      { slot: 0, name: "  <b>A very long name indeed</b>  " },
    ]);

    const decoded = Protocol.decodeHost(
      Protocol.encodeControl({ type: "setup", setup, playing: false }),
    );

    assert.ok(decoded?.type === "setup");
    const name = decoded.setup.participants[0]?.name ?? "";
    assert.ok(name.length <= Setup.NAME_LENGTH);
    assert.ok(!name.includes("<"));
  });
});
