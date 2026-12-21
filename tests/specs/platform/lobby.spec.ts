import * as Game from "#/src/kit/game.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import * as Protocol from "#/src/platform/protocol.ts";
import * as RoomCode from "#/src/platform/room-code.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const GAME = "test-game";

const HALF = 0.5;

function joined(state: Lobby.State, name: string): Lobby.State {
  const result = Lobby.join(state, name);
  assert.ok(result);
  return result.state;
}

function full(): Lobby.State {
  let state = Lobby.create(GAME);
  for (let slot = 0; slot < Game.MAX_PLAYERS; slot++) {
    state = joined(state, `P${String(slot)}`);
  }
  return state;
}

describe("lobby", () => {
  it("gives the first player the host's slot and frees slots of players who leave", () => {
    let state = joined(Lobby.create(GAME), "Ana");
    state = joined(state, "Ben");
    state = Lobby.leave(state, 1);

    const again = Lobby.join(state, "Cleo");

    assert.equal(Lobby.player(state, Lobby.HOST_SLOT)?.name, "Ana");
    assert.equal(again?.slot, 1);
  });

  it("marks a player as away until they are back or leave", () => {
    let state = joined(joined(Lobby.create(GAME), "Ana"), "Ben");

    state = Lobby.markAway(state, 1);
    assert.ok(Lobby.isAway(state, 1));
    assert.deepEqual(
      Lobby.awayPlayers(state).map((entry) => entry.name),
      ["Ben"],
    );
    assert.ok(!Lobby.isAway(Lobby.markBack(state, 1), 1));
    assert.deepEqual(Lobby.leave(state, 1).away, []);
    assert.deepEqual(Lobby.markAway(state, Game.MAX_PLAYERS - 1).away, [1]);
  });

  it("gives no more than eight players a slot", () => {
    assert.ok(Lobby.isFull(full()));
    assert.equal(Lobby.join(full(), "Late"), null);
  });

  it("starts a match for everyone in the lobby and numbers each match", () => {
    const state = joined(joined(Lobby.create(GAME), "Ana"), "Ben");

    const first = Lobby.startMatch(state);
    const second = Lobby.startMatch(Lobby.endMatch(first));

    assert.deepEqual(first.match, { number: 1, game: GAME, slots: [0, 1] });
    assert.equal(second.match?.number, first.match.number + 1);
    assert.deepEqual(Lobby.matchPlayers(first), state.players);
  });

  it("starts no match without a game and keeps the game while one runs", () => {
    const state = joined(Lobby.create(null), "Ana");
    const running = Lobby.startMatch(Lobby.selectGame(state, GAME));

    assert.equal(Lobby.startMatch(state).match, null);
    assert.equal(Lobby.selectGame(running, null).game, GAME);
  });

  it("counts a player who joins during a match as waiting", () => {
    const running = Lobby.startMatch(joined(Lobby.create(GAME), "Ana"));
    const late = Lobby.join(running, "Late");
    assert.ok(late);

    assert.ok(Lobby.plays(late.state, Lobby.HOST_SLOT));
    assert.ok(!Lobby.plays(late.state, late.slot));
  });

  it("cleans up names", () => {
    assert.equal(Lobby.cleanName("   "), "Player");
    assert.equal(Lobby.cleanName("<script>"), "script");
    assert.equal(
      Lobby.cleanName("A name that is far too long").length,
      Lobby.NAME_LENGTH,
    );
  });
});

describe("protocol", () => {
  it("accepts the lobby the host sends", () => {
    const lobby = Lobby.startMatch(joined(Lobby.create(GAME), "Ana"));

    assert.deepEqual(Protocol.parseHost({ type: "lobby", lobby }), {
      type: "lobby",
      lobby,
    });
  });

  it("accepts connection quality from the host and a guest's goodbye", () => {
    const quality = [{ slot: 1, rtt: 42, relay: true }];

    assert.deepEqual(Protocol.parseHost({ type: "quality", quality }), {
      type: "quality",
      quality,
    });
    assert.deepEqual(Protocol.parseGuest({ type: "bye" }), { type: "bye" });
  });

  it("rejects malformed, unknown or hostile messages", () => {
    const garbage: unknown[] = [
      null,
      "hello",
      { type: "teleport" },
      { type: "welcome", slot: Game.MAX_PLAYERS },
      { type: "hello", name: 7, version: Protocol.VERSION, token: "t" },
      { type: "hello", name: "Ana", version: Protocol.VERSION },
      { type: "quality", quality: [{ slot: 1, rtt: "fast", relay: false }] },
      {
        type: "lobby",
        lobby: {
          players: [{ slot: -1, name: "X" }],
          game: null,
          match: null,
          played: 0,
        },
      },
      { type: "bye", reason: "bored" },
    ];

    for (const data of garbage) {
      assert.equal(Protocol.parseHost(data), null);
      assert.equal(Protocol.parseGuest(data), null);
    }
  });

  it("cleans names a guest sends", () => {
    const message = Protocol.parseGuest({
      type: "hello",
      name: "  <b>A very long name indeed</b>  ",
      version: Protocol.VERSION,
      token: "tab-token",
    });

    assert.ok(message?.type === "hello");
    assert.equal(message.name.length, Lobby.NAME_LENGTH);
    assert.ok(!message.name.includes("<"));
  });
});

describe("room code", () => {
  it("creates short codes without look-alike characters", () => {
    const code = RoomCode.create(() => HALF);

    assert.equal(code.length, RoomCode.LENGTH);
    assert.equal(RoomCode.normalize(code), code);
    assert.doesNotMatch(RoomCode.create(), /[01IO]/u);
  });

  it("accepts codes typed sloppily and rejects impossible ones", () => {
    assert.equal(RoomCode.normalize(" ab-cd "), "ABCD");
    assert.equal(RoomCode.normalize("ABC"), null);
    assert.equal(RoomCode.normalize("AB0D"), null);
  });
});
