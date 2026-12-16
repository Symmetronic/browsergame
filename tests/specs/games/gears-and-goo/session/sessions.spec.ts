import { Difficulty } from "#/src/games/gears-and-goo/game/bot.ts";
import { Style } from "#/src/games/gears-and-goo/game/rules.ts";
import { Command } from "#/src/games/gears-and-goo/game/world.ts";
import {
  Mode,
  type Lineup,
  type Picture,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import {
  Guest,
  Host,
  type Listener,
} from "#/src/games/gears-and-goo/session/session.ts";
import { createGameNetwork } from "#/tests/utils/game-network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const PLAYERS = [
  { slot: 0, name: "Host" },
  { slot: 1, name: "Guest" },
] as const;
const TICK_MS = 50;
const STEPS = 20;

interface Record {
  lineups: Lineup[];
  starts: { readonly lineup: Lineup; readonly seat: number }[];
  pictures: Picture[];
}

function recorder(): { readonly record: Record; readonly listener: Listener } {
  const record: Record = { lineups: [], starts: [], pictures: [] };
  return {
    record,
    listener: {
      lineup: (lineup) => record.lineups.push(lineup),
      start: (lineup, seat) => record.starts.push({ lineup, seat }),
      picture: (picture) => record.pictures.push(picture),
    },
  };
}

function setup(): {
  readonly host: Host;
  readonly guest: Guest;
  readonly hosted: Record;
  readonly guested: Record;
  readonly network: ReturnType<typeof createGameNetwork>;
} {
  const network = createGameNetwork(PLAYERS, 0);
  const atHost = recorder();
  const atGuest = recorder();
  const host = new Host(network.net(0), atHost.listener);
  const guest = new Guest(network.net(1), atGuest.listener);
  host.announce();
  network.flush();
  return {
    host,
    guest,
    hosted: atHost.record,
    guested: atGuest.record,
    network,
  };
}

describe("gears-and-goo sessions", () => {
  it("shares the lineup and team mode with guests", () => {
    const { host, guested, network } = setup();
    host.addBot(Difficulty.Hard);
    host.setMode(Mode.Duel);
    network.flush();
    const lineup = guested.lineups.at(-1);
    assert.equal(lineup?.mode, Mode.Duel);
    assert.equal(lineup.entrants.length, PLAYERS.length + 1);
    assert.deepEqual(
      new Set(lineup.entrants.map((entrant) => entrant.team)),
      new Set([0, 1]),
    );
  });

  it("lets the host cycle and remove bots", () => {
    const { host, hosted } = setup();
    host.addBot(Difficulty.Easy);
    const bot =
      hosted.lineups
        .at(-1)
        ?.entrants.findIndex((entrant) => entrant.slot === null) ?? -1;
    host.cycleBot(bot);
    assert.equal(
      hosted.lineups.at(-1)?.entrants[bot]?.difficulty,
      Difficulty.Normal,
    );
    host.removeBot(bot);
    assert.equal(hosted.lineups.at(-1)?.entrants.length, PLAYERS.length);
  });

  it("starts the match everywhere and streams pictures to guests", () => {
    const { host, hosted, guested, network } = setup();
    host.start();
    network.flush();
    assert.equal(hosted.starts.length, 1);
    assert.equal(guested.starts.length, 1);
    const seat = guested.starts[0]?.seat ?? -1;
    assert.ok(seat >= 0);
    for (let step = 0; step < STEPS; step += 1) {
      host.advance(TICK_MS);
    }
    network.flush();
    assert.ok(guested.pictures.length > 0);
    assert.equal(guested.pictures.at(-1)?.tick, hosted.pictures.at(-1)?.tick);
  });

  it("applies guest orders on the host", () => {
    const { host, guest, guested, network } = setup();
    host.start();
    network.flush();
    const seat = guested.starts[0]?.seat ?? -1;
    const base =
      host.running?.bases.find((entry) => entry.owner === seat)?.id ?? -1;
    guest.order({ type: Command.Specialize, base, style: Style.Goo });
    network.flush();
    assert.equal(host.running?.bases[base]?.style, Style.Goo);
  });

  it("hands a leaving player over to a bot", () => {
    const { host, guested, network } = setup();
    host.start();
    network.flush();
    const seat = guested.starts[0]?.seat ?? -1;
    network.leave(1);
    for (let step = 0; step < STEPS * STEPS; step += 1) {
      host.advance(TICK_MS);
    }
    assert.ok(
      host.running?.bases.some(
        (base) => base.owner === seat && base.style !== null,
      ),
    );
  });
});
