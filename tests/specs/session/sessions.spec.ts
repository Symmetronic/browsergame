import * as Arena from "#/src/game/arena.ts";
import * as Bot from "#/src/game/bot.ts";
import * as Match from "#/src/game/match.ts";
import * as Round from "#/src/game/round.ts";
import * as Guest from "#/src/session/guest.ts";
import * as Host from "#/src/session/host.ts";
import * as Lobby from "#/src/session/lobby.ts";
import * as Session from "#/src/session/session.ts";
import { createRoom, ManualClock, type Wire } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 9;

const FRAME_MS = 16;

const ROUND_TRIP_FRAMES = 3;

const ONE_SECOND = 1000;

const HOST_COLOR = 0;

const GUEST_COLOR = 1;

const ROOM = "ABCD";

const BYTES_PER_KILOBYTE = 1024;

const MAX_KILOBYTES_PER_SECOND = 6;

const NEARLY_A_TILE = 0.5;

const FUSES = 4;

const PEOPLE = 2;

interface Table {
  readonly clock: ManualClock;
  readonly host: Session.Session;
  readonly guests: { session: Session.Session; wire: Wire }[];
  readonly endings: (session: Session.Session) => readonly Session.Ending[];
  readonly join: (name?: string) => Session.Session;
  readonly run: (milliseconds: number) => void;
  readonly roomClosed: () => boolean;
}

function table(): Table {
  const clock = new ManualClock();
  const room = createRoom();
  const host = Host.create({
    name: "Host",
    color: HOST_COLOR,
    room: room.room,
    roomCode: ROOM,
    clock: clock.now,
    seed: SEED,
  });
  const guests: { session: Session.Session; wire: Wire }[] = [];
  const endings = new Map<Session.Session, Session.Ending[]>();
  function run(milliseconds: number): void {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += FRAME_MS) {
      const now = clock.advance(FRAME_MS);
      host.advance(now);
      for (const guest of guests) {
        guest.session.advance(now);
        guest.wire.flush();
      }
    }
  }
  return {
    clock,
    host,
    guests,
    join(name = "Guest") {
      const wire = room.connect();
      const session = Guest.create({
        name,
        color: GUEST_COLOR,
        link: wire.guest,
        roomCode: ROOM,
        clock: clock.now,
      });
      const ended: Session.Ending[] = [];
      endings.set(session, ended);
      session.onEvent((event) => {
        if (event.type === "ended") {
          ended.push(event.ending);
        }
      });
      guests.push({ session, wire });
      run(FRAME_MS * ROUND_TRIP_FRAMES);
      return session;
    },
    run,
    endings: (session) => endings.get(session) ?? [],
    roomClosed: room.closed,
  };
}

function controls(session: Session.Session): Session.HostControls {
  assert.ok(session.controls);
  return session.controls;
}

function viewOf(session: Session.Session, table: Table): Session.View {
  const view = session.view(table.clock.now());
  assert.ok(view);
  return view;
}

function playerOf(view: Session.View, slot: number | null): Round.Player {
  const player = view.round.players.find((entry) => entry.slot === slot);
  assert.ok(player);
  return player;
}

function freeDirection(
  view: Session.View,
  player: Round.Player,
): Arena.Direction {
  const here = Round.cellUnder(view.round.layout, player);
  const direction = Arena.DIRECTIONS.find((candidate) => {
    const next = Arena.neighbor(view.round.layout, here, candidate);
    return next !== null && view.round.tiles[next] === Arena.Tile.Floor;
  });
  assert.ok(direction);
  return direction;
}

function untilPlaying(game: Table): void {
  game.run(Match.COUNTDOWN_TICKS * Session.TICK_MS + ONE_SECOND);
}

describe("local session", () => {
  it("seats the player with three bots and starts a match on request", () => {
    const clock = new ManualClock();
    const session = Host.create({
      name: "Solo",
      color: HOST_COLOR,
      room: null,
      roomCode: null,
      clock: clock.now,
      seed: SEED,
    });

    controls(session).start();
    session.advance(clock.advance(ONE_SECOND));

    assert.equal(session.role, Session.Role.Local);
    assert.deepEqual(
      session.lobby().participants.map((entry) => entry.kind),
      [Lobby.Kind.Human, Lobby.Kind.Bot, Lobby.Kind.Bot, Lobby.Kind.Bot],
    );
    assert.ok(session.playing());
    assert.equal(
      session.view(clock.now())?.round.players.length,
      session.lobby().participants.length,
    );
  });
});

describe("online session", () => {
  it("seats a joining guest in the host's lobby", () => {
    const game = table();

    const guest = game.join("Mika");

    assert.equal(guest.me(), 1);
    for (const session of [game.host, guest]) {
      assert.deepEqual(
        session.lobby().participants.map((entry) => entry.name),
        ["Host", "Mika"],
      );
    }
  });

  it("keeps control messages in order even when the network reorders them", () => {
    const game = table();
    const guest = game.join();
    const wire = game.guests[0]?.wire;
    assert.ok(wire);

    controls(game.host).setArena(Arena.Id.Ice);
    controls(game.host).addBot(Bot.Difficulty.Hard);
    controls(game.host).setArena(Arena.Id.Portals);
    wire.flush("reversed");

    assert.equal(guest.lobby().arena, Arena.Id.Portals);
    assert.equal(
      guest.lobby().participants.length,
      game.host.lobby().participants.length,
    );
  });

  it("shows the guest the host's arena once the match starts", () => {
    const game = table();
    const guest = game.join();

    controls(game.host).start();
    game.run(ONE_SECOND);

    assert.ok(guest.playing());
    assert.deepEqual(
      viewOf(guest, game).round.tiles,
      viewOf(game.host, game).round.tiles,
    );
  });

  it("moves the guest's own blob at once and the host agrees shortly after", () => {
    const game = table();
    const guest = game.join();
    controls(game.host).start();
    untilPlaying(game);
    const view = viewOf(guest, game);
    const start = playerOf(view, guest.me());
    const direction = freeDirection(view, start);
    const { dx, dy } = Arena.offsetOf(direction);

    guest.steer(direction);
    guest.advance(game.clock.advance(Session.TICK_MS));
    const predicted = playerOf(viewOf(guest, game), guest.me());
    game.run(ONE_SECOND);
    guest.steer(null);
    game.run(ONE_SECOND);

    const progress = (player: Round.Player): number =>
      (player.x - start.x) * dx + (player.y - start.y) * dy;
    assert.ok(progress(predicted) > 0);
    const onHost = playerOf(viewOf(game.host, game), guest.me());
    const onGuest = playerOf(viewOf(guest, game), guest.me());
    assert.ok(progress(onHost) > 0);
    assert.ok(Math.abs(onHost.x - onGuest.x) < NEARLY_A_TILE);
    assert.ok(Math.abs(onHost.y - onGuest.y) < NEARLY_A_TILE);
  });

  it("keeps the guest's arena in step while crates break, sending only changes", () => {
    const game = table();
    const guest = game.join();
    controls(game.host).addBot(Bot.Difficulty.Hard);
    controls(game.host).addBot(Bot.Difficulty.Hard);
    controls(game.host).start();
    untilPlaying(game);
    const before = viewOf(game.host, game).round.tiles;

    game.run(Round.FUSE_TICKS * Session.TICK_MS * FUSES);

    const hostTiles = viewOf(game.host, game).round.tiles;
    assert.notDeepEqual(hostTiles, before);
    assert.deepEqual(viewOf(guest, game).round.tiles, hostTiles);
  });

  it("sends the guest only a few kilobytes per second during play", () => {
    const game = table();
    game.join();
    for (const difficulty of Bot.DIFFICULTIES) {
      controls(game.host).addBot(difficulty);
    }
    controls(game.host).start();
    untilPlaying(game);
    const wire = game.guests[0]?.wire;
    assert.ok(wire);
    const before = wire.bytesToGuest();

    game.run(ONE_SECOND);

    const kilobytes = (wire.bytesToGuest() - before) / BYTES_PER_KILOBYTE;
    assert.ok(
      kilobytes < MAX_KILOBYTES_PER_SECOND,
      `${kilobytes.toFixed(1)} KB/s`,
    );
  });

  it("hands a guest who leaves mid-match to a bot", () => {
    const game = table();
    const guest = game.join();
    controls(game.host).start();
    game.run(ONE_SECOND);

    guest.leave();
    game.run(ONE_SECOND);

    assert.deepEqual(
      game.host.lobby().participants.map((entry) => entry.kind),
      [Lobby.Kind.Human, Lobby.Kind.Bot],
    );
  });

  it("frees the seat of a guest who leaves the lobby", () => {
    const game = table();
    const guest = game.join();

    guest.leave();
    game.run(ONE_SECOND);

    assert.equal(game.host.lobby().participants.length, 1);
  });

  it("drops a guest who stops answering", () => {
    const game = table();
    game.join();
    game.guests.length = 0;

    game.run(Session.TIMEOUT_MS + ONE_SECOND);

    assert.equal(game.host.lobby().participants.length, 1);
  });

  it("tells guests when the host leaves", () => {
    const game = table();
    const guest = game.join();

    game.host.leave();
    game.run(FRAME_MS);

    assert.deepEqual(game.endings(guest), [Session.Ending.HostLeft]);
    assert.ok(game.roomClosed());
  });

  it("turns away a guest when all eight seats are taken by people", () => {
    const game = table();
    for (let seat = 1; seat < Arena.MAX_PLAYERS; seat++) {
      game.join();
    }
    const late = game.join("Late");

    game.run(FRAME_MS);

    assert.deepEqual(game.endings(late), [Session.Ending.RoomFull]);
    assert.equal(game.host.lobby().participants.length, Arena.MAX_PLAYERS);
  });

  it("gives a bot's seat to a guest joining a full lobby", () => {
    const game = table();
    for (let seat = 1; seat < Arena.MAX_PLAYERS; seat++) {
      controls(game.host).addBot(Bot.Difficulty.Easy);
    }

    const guest = game.join("Late");

    assert.notEqual(guest.me(), null);
    assert.equal(
      game.host
        .lobby()
        .participants.filter((entry) => entry.kind === Lobby.Kind.Human).length,
      PEOPLE,
    );
  });

  it("shares emotes with everyone, but not faster than the cooldown", () => {
    const game = table();
    const guest = game.join();
    const seen: number[] = [];
    game.host.onEvent((event) => {
      if (event.type === "emote") {
        seen.push(event.slot);
      }
    });

    guest.emote(1);
    guest.emote(1);
    game.run(FRAME_MS);

    assert.deepEqual(seen, [guest.me()]);
  });
});
