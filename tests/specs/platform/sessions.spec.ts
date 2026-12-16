import * as Game from "#/src/kit/game.ts";
import * as Failure from "#/src/platform/failure.ts";
import * as Guest from "#/src/platform/guest.ts";
import * as Host from "#/src/platform/host.ts";
import * as Session from "#/src/platform/session.ts";
import { createRoom, ManualClock, type Wire } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAME_MS = 16;

const ONE_SECOND = 1000;

const GAME = "test-game";

const OTHER_GAME = "other-game";

const ROOM = "ABCD";

const HOST = 0;

const FIRST_GUEST = 1;

const SECOND_GUEST = 2;

const JOIN_FRAMES = 2;

const PING_SECONDS = 2;

const FIRST_MESSAGES = new TextEncoder().encode("abc");

const REPLY = 4;

const UNORDERED = 5;

const STALE = 6;

const FRESH = 7;

interface Table {
  readonly clock: ManualClock;
  readonly host: Session.Session;
  readonly guests: { session: Session.Session; wire: Wire }[];
  readonly endings: (session: Session.Session) => readonly Session.Ending[];
  readonly join: (name?: string) => Session.Session;
  readonly run: (milliseconds: number) => void;
  readonly roomClosed: () => boolean;
}

async function table(): Promise<Table> {
  const clock = new ManualClock();
  const room = createRoom();
  const host = Host.create({
    name: "Host",
    game: GAME,
    clock: clock.now,
    openRoom: () => Promise.resolve(room.room),
    roomCode: () => ROOM,
  });
  await controls(host).invite();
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
      run(FRAME_MS * JOIN_FRAMES);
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

function matchOf(session: Session.Session): Session.Match {
  const match = session.match();
  assert.ok(match);
  return match;
}

function channelTo(match: Session.Match, slot: number): Game.Channel {
  const channel = match.channels.find((entry) => entry.slot === slot);
  assert.ok(channel);
  return channel;
}

function inbox(channel: Game.Channel): number[] {
  const received: number[] = [];
  channel.onMessage((data) => {
    received.push(...data);
  });
  return received;
}

describe("local lobby", () => {
  it("gives a lone player a slot and starts the picked game without a room", () => {
    let opened = false;
    const host = Host.create({
      name: "Solo",
      game: GAME,
      clock: new ManualClock().now,
      openRoom: () => {
        opened = true;
        return Promise.resolve(createRoom().room);
      },
    });

    controls(host).start();

    assert.ok(!opened);
    assert.equal(host.roomCode(), null);
    assert.deepEqual(matchOf(host).players, [{ slot: HOST, name: "Solo" }]);
    assert.equal(matchOf(host).game, GAME);
    assert.deepEqual(matchOf(host).channels, []);
  });

  it("opens a room only when the player invites friends, retrying taken codes", async () => {
    const codes = ["TAKE", "FREE"];
    const host = Host.create({
      name: "Solo",
      game: GAME,
      clock: new ManualClock().now,
      openRoom: (code) =>
        code === "TAKE"
          ? Promise.reject(new Failure.NetworkError(Failure.Failure.RoomTaken))
          : Promise.resolve(createRoom().room),
      roomCode: () => codes.shift() ?? "NONE",
    });

    const code = await controls(host).invite();

    assert.equal(code, "FREE");
    assert.equal(host.roomCode(), "FREE");
  });
});

describe("online lobby", () => {
  it("gives joining guests a slot and shows everyone the same lobby", async () => {
    const game = await table();

    const guest = game.join("Mika");

    assert.equal(guest.me(), FIRST_GUEST);
    for (const session of [game.host, guest]) {
      assert.deepEqual(
        session.lobby().players.map((entry) => entry.name),
        ["Host", "Mika"],
      );
    }
  });

  it("shows guests the game the host picks", async () => {
    const game = await table();
    const guest = game.join();

    controls(game.host).selectGame(OTHER_GAME);
    game.run(FRAME_MS);

    assert.equal(guest.lobby().game, OTHER_GAME);
  });

  it("keeps lobby updates in order even when the network reorders them", async () => {
    const game = await table();
    const guest = game.join();
    const wire = game.guests[0]?.wire;
    assert.ok(wire);

    controls(game.host).selectGame(null);
    controls(game.host).selectGame(OTHER_GAME);
    controls(game.host).selectGame(GAME);
    wire.flush("reversed");

    assert.equal(guest.lobby().game, GAME);
  });

  it("starts the game for everyone in the lobby, with the host in charge", async () => {
    const game = await table();
    const guest = game.join("Mika");

    controls(game.host).start();
    game.run(FRAME_MS);

    const onHost = matchOf(game.host);
    const onGuest = matchOf(guest);
    assert.equal(onGuest.number, onHost.number);
    assert.equal(onGuest.game, GAME);
    assert.deepEqual(onGuest.players, onHost.players);
    assert.equal(onGuest.me, FIRST_GUEST);
    assert.equal(onGuest.host, HOST);
    assert.notEqual(onHost.backToLobby, null);
    assert.equal(onGuest.backToLobby, null);
  });

  it("delivers game messages in order both ways, queued until the game listens", async () => {
    const game = await table();
    const guest = game.join();
    const wire = game.guests[0]?.wire;
    assert.ok(wire);
    controls(game.host).start();
    game.run(FRAME_MS);
    const toGuest = channelTo(matchOf(game.host), FIRST_GUEST);
    const toHost = channelTo(matchOf(guest), HOST);

    for (const message of FIRST_MESSAGES) {
      toGuest.send(Uint8Array.of(message));
    }
    toHost.send(Uint8Array.of(REPLY));
    wire.flush("reversed");
    const atGuest = inbox(toHost);
    const atHost = inbox(toGuest);
    toGuest.sendUnordered(Uint8Array.of(UNORDERED));
    wire.flush();

    assert.deepEqual(atGuest, [...FIRST_MESSAGES, UNORDERED]);
    assert.deepEqual(atHost, [REPLY]);
  });

  it("brings everyone back to the lobby when the host ends the game", async () => {
    const game = await table();
    const guest = game.join();
    controls(game.host).start();
    game.run(FRAME_MS);
    const stale = channelTo(matchOf(game.host), FIRST_GUEST);

    matchOf(game.host).backToLobby?.();
    game.run(FRAME_MS);
    controls(game.host).start();
    game.run(FRAME_MS);
    const received = inbox(channelTo(matchOf(guest), HOST));
    stale.send(Uint8Array.of(STALE));
    channelTo(matchOf(game.host), FIRST_GUEST).send(Uint8Array.of(FRESH));
    game.run(FRAME_MS);

    assert.deepEqual(received, [FRESH]);
  });

  it("lets a guest who joins during a game wait in the lobby for the next one", async () => {
    const game = await table();
    game.join();
    controls(game.host).start();
    game.run(FRAME_MS);

    const late = game.join("Late");

    assert.equal(late.match(), null);
    assert.equal(late.lobby().players.length, SECOND_GUEST + 1);
    assert.equal(matchOf(game.host).players.length, SECOND_GUEST);
  });

  it("tells the game on every side when a player leaves mid-game", async () => {
    const game = await table();
    game.join();
    const other = game.join();
    controls(game.host).start();
    game.run(FRAME_MS);
    const seenByHost: number[] = [];
    const seenByOther: number[] = [];
    matchOf(game.host).onLeave((slot) => seenByHost.push(slot));
    matchOf(other).onLeave((slot) => seenByOther.push(slot));

    game.guests[0]?.session.leave();
    game.run(ONE_SECOND);

    assert.deepEqual(seenByHost, [FIRST_GUEST]);
    assert.deepEqual(seenByOther, [FIRST_GUEST]);
    assert.deepEqual(
      game.host.lobby().players.map((entry) => entry.slot),
      [HOST, SECOND_GUEST],
    );
  });

  it("drops a guest who stops answering", async () => {
    const game = await table();
    game.join();
    game.guests.length = 0;

    game.run(Session.TIMEOUT_MS + ONE_SECOND);

    assert.equal(game.host.lobby().players.length, 1);
  });

  it("measures the round trip to the host", async () => {
    const game = await table();
    const guest = game.join();

    game.run(ONE_SECOND * PING_SECONDS);

    assert.notEqual(guest.latency(), null);
  });

  it("tells guests when the host leaves", async () => {
    const game = await table();
    const guest = game.join();

    game.host.leave();
    game.run(FRAME_MS);

    assert.deepEqual(game.endings(guest), [Session.Ending.HostLeft]);
    assert.ok(game.roomClosed());
  });

  it("turns away a guest when all eight slots are taken", async () => {
    const game = await table();
    for (let slot = 1; slot < Game.MAX_PLAYERS; slot++) {
      game.join();
    }
    const late = game.join("Late");

    game.run(FRAME_MS);

    assert.deepEqual(game.endings(late), [Session.Ending.RoomFull]);
    assert.equal(game.host.lobby().players.length, Game.MAX_PLAYERS);
  });
});
