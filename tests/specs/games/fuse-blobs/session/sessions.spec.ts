import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import * as Guest from "#/src/games/fuse-blobs/session/guest.ts";
import * as Host from "#/src/games/fuse-blobs/session/host.ts";
import * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import {
  createGameNetwork,
  type GameNetwork,
} from "#/tests/utils/game-network.ts";
import { ManualClock } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 9;

const FRAME_MS = 16;

const ONE_SECOND = 1000;

const HOST = 0;

const GUEST = 1;

const BYTES_PER_KILOBYTE = 1024;

const MAX_KILOBYTES_PER_SECOND = 6;

const NEARLY_A_TILE = 0.5;

const FUSES = 4;

const STARTING_BLOBS = 4;

const FIRST_BOT = 2;

interface Table {
  readonly clock: ManualClock;
  readonly network: GameNetwork;
  readonly host: Session.Session;
  readonly guest: Session.Session;
  readonly run: (milliseconds: number) => void;
}

function table(): Table {
  const clock = new ManualClock();
  const network = createGameNetwork(
    [
      { slot: HOST, name: "Host" },
      { slot: GUEST, name: "Mika" },
    ],
    HOST,
  );
  const host = Host.create({
    net: network.net(HOST),
    clock: clock.now,
    seed: SEED,
  });
  const guest = Guest.create({ net: network.net(GUEST), clock: clock.now });
  function run(milliseconds: number): void {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += FRAME_MS) {
      const now = clock.advance(FRAME_MS);
      host.advance(now);
      guest.advance(now);
      network.flush();
    }
  }
  run(FRAME_MS);
  return { clock, network, host, guest, run };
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

describe("setup", () => {
  it("seats a lone player with three bots and starts a match on request", () => {
    const clock = new ManualClock();
    const network = createGameNetwork([{ slot: HOST, name: "Solo" }], HOST);
    const session = Host.create({
      net: network.net(HOST),
      clock: clock.now,
      seed: SEED,
    });

    controls(session).start();
    session.advance(clock.advance(ONE_SECOND));

    assert.deepEqual(
      session.setup().participants.map((entry) => entry.kind),
      [Setup.Kind.Human, Setup.Kind.Bot, Setup.Kind.Bot, Setup.Kind.Bot],
    );
    assert.ok(session.playing());
    assert.equal(
      session.view(clock.now())?.round.players.length,
      STARTING_BLOBS,
    );
  });

  it("shows the guest every change the host makes", () => {
    const game = table();

    controls(game.host).setArena(Arena.Id.Ice);
    controls(game.host).addBot(Bot.Difficulty.Hard);
    controls(game.host).setArena(Arena.Id.Portals);
    game.run(FRAME_MS);

    assert.equal(game.guest.setup().arena, Arena.Id.Portals);
    assert.deepEqual(game.guest.setup(), game.host.setup());
    assert.equal(game.guest.setup().participants[GUEST]?.name, "Mika");
  });

  it("lets the host remove bots but not people", () => {
    const game = table();

    controls(game.host).removeBot(GUEST);
    controls(game.host).removeBot(STARTING_BLOBS - 1);

    assert.deepEqual(
      game.host.setup().participants.map((entry) => entry.slot),
      [HOST, GUEST, FIRST_BOT],
    );
  });
});

describe("match", () => {
  it("shows the guest the host's arena once the match starts", () => {
    const game = table();
    const guest = game.guest;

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
    const guest = game.guest;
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
    const guest = game.guest;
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
    for (const difficulty of Bot.DIFFICULTIES) {
      controls(game.host).addBot(difficulty);
    }
    controls(game.host).start();
    untilPlaying(game);
    const before = game.network.bytesTo(GUEST);

    game.run(ONE_SECOND);

    const kilobytes =
      (game.network.bytesTo(GUEST) - before) / BYTES_PER_KILOBYTE;
    assert.ok(
      kilobytes < MAX_KILOBYTES_PER_SECOND,
      `${kilobytes.toFixed(1)} KB/s`,
    );
  });

  it("hands a guest who leaves mid-match to a bot", () => {
    const game = table();
    controls(game.host).start();
    game.run(ONE_SECOND);

    game.network.leave(GUEST);
    game.run(ONE_SECOND);

    assert.equal(
      Setup.participant(game.host.setup(), GUEST)?.kind,
      Setup.Kind.Bot,
    );
  });

  it("brings a reloaded guest back into the running match", () => {
    const game = table();
    controls(game.host).start();
    game.run(ONE_SECOND);
    const reloaded = Guest.create({
      net: game.network.net(GUEST),
      clock: game.clock.now,
    });
    const advance = (): void => {
      for (let elapsed = 0; elapsed < ONE_SECOND; elapsed += FRAME_MS) {
        const now = game.clock.advance(FRAME_MS);
        game.host.advance(now);
        reloaded.advance(now);
        game.network.flush();
      }
    };
    advance();
    assert.equal(reloaded.playing(), false);

    game.network.rejoin(GUEST);
    advance();

    assert.ok(reloaded.playing());
    assert.deepEqual(
      viewOf(reloaded, game).round.tiles,
      viewOf(game.host, game).round.tiles,
    );
  });

  it("frees the slot of a guest who leaves during the setup", () => {
    const game = table();

    game.network.leave(GUEST);
    game.run(ONE_SECOND);

    assert.equal(Setup.participant(game.host.setup(), GUEST), null);
  });

  it("shares emotes with everyone, but not faster than the cooldown", () => {
    const game = table();
    const guest = game.guest;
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
