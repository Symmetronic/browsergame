import { Cosmetic, Slot } from "#/src/games/cat-pier/game/cosmetics.ts";
import { Phase, type MatchEvent } from "#/src/games/cat-pier/game/events.ts";
import { Team } from "#/src/games/cat-pier/game/tuning.ts";
import { Role } from "#/src/games/cat-pier/session/roles.ts";
import { Session } from "#/src/games/cat-pier/session/session.ts";
import {
  createGameNetwork,
  type GameNetwork,
} from "#/tests/utils/game-network.ts";
import { ManualClock } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const HOST = 0;
const GUEST = 1;
const THIRD = 2;
const FRAME_MS = 50;
const MS = 1000;
const ONE_SECOND_FRAMES = MS / FRAME_MS;
const LOOK = { yaw: 0.5, pitch: -0.3 };
const PRECISION = 1e-3;
const BYTES_PER_KILOBYTE = 1024;
const MAX_KILOBYTES_PER_SECOND = 3;
const HALF = 0.5;
const ROUND_TRIP = 2;

interface Table {
  readonly clock: ManualClock;
  readonly network: GameNetwork;
  readonly sessions: readonly Session[];
  readonly run: (frames: number) => void;
}

function table(): Table {
  const clock = new ManualClock();
  const network = createGameNetwork(
    [
      { slot: HOST, name: "Host" },
      { slot: GUEST, name: "Mika" },
      { slot: THIRD, name: "Ida" },
    ],
    HOST,
  );
  const sessions = [HOST, GUEST, THIRD].map(
    (slot) =>
      new Session({
        net: network.net(slot),
        random: () => HALF,
        clock: clock.now,
      }),
  );
  return {
    clock,
    network,
    sessions,
    run: (frames) => {
      for (let i = 0; i < frames; i++) {
        clock.advance(FRAME_MS);
        for (const session of sessions) {
          session.tick(FRAME_MS / MS);
        }
        network.flush();
      }
    },
  };
}

function at(sessions: readonly Session[], index: number): Session {
  const session = sessions[index];
  assert.ok(session !== undefined);
  return session;
}

describe("cat pier sessions", () => {
  it("lets guests pick teams and roles before the match", () => {
    const t = table();
    const host = at(t.sessions, HOST);
    const guest = at(t.sessions, GUEST);
    t.run(1);
    guest.seat(Team.Red, null);
    t.run(ROUND_TRIP);
    guest.seat(Team.Red, Role.Eyes);
    t.run(ROUND_TRIP);
    assert.equal(host.lineup()[Team.Red][Role.Eyes], GUEST);
    assert.equal(guest.mine().team, Team.Red);
    assert.deepEqual(guest.mine().roles, [Role.Eyes]);
    guest.outfit({
      [Slot.Hat]: Cosmetic.Crown,
      [Slot.Neck]: null,
      [Slot.Fur]: null,
    });
    t.run(ROUND_TRIP);
    assert.equal(
      at(t.sessions, THIRD).outfitOf(Team.Red)[Slot.Hat],
      Cosmetic.Crown,
    );
  });

  it("starts a match that every phone can see and steer", () => {
    const t = table();
    const host = at(t.sessions, HOST);
    const guest = at(t.sessions, GUEST);
    const events: MatchEvent[] = [];
    guest.onEvent((event) => {
      events.push(event);
    });
    t.run(1);
    host.start();
    t.run(ONE_SECOND_FRAMES * MATCH_START_SECONDS);
    const snapshot = guest.snapshot();
    assert.equal(snapshot?.phase, Phase.Fishing);
    assert.ok(events.some((e) => e.type === "say"));
    const team = guest.mine().team;
    assert.ok(team !== null);
    assert.ok(
      guest.mine().roles.includes(Role.Eyes) || guest.mine().roles.length > 0,
    );
    guest.look(LOOK);
    t.run(ONE_SECOND_FRAMES);
    const eyes = host.lineup()[team][Role.Eyes];
    const pier = host.snapshot()?.piers.find((p) => p.team === team);
    if (eyes === GUEST) {
      assert.ok(Math.abs((pier?.look.yaw ?? 0) - LOOK.yaw) < PRECISION);
    }
    assert.ok(Math.abs(guest.hostNow() - host.hostNow()) < FRAME_MS);
    const before = t.network.bytesTo(GUEST);
    t.run(ONE_SECOND_FRAMES);
    const kilobytes = (t.network.bytesTo(GUEST) - before) / BYTES_PER_KILOBYTE;
    assert.ok(
      kilobytes < MAX_KILOBYTES_PER_SECOND,
      `${String(kilobytes)} kB/s`,
    );
  });

  it("hands roles of a leaving cat to its teammates", () => {
    const t = table();
    const host = at(t.sessions, HOST);
    t.run(1);
    host.start();
    t.run(1);
    t.network.leave(THIRD);
    t.run(ROUND_TRIP);
    const roles = host.lineup();
    for (const team of [Team.Red, Team.Blue]) {
      for (const role of [Role.Eyes, Role.PawOne, Role.PawTwo]) {
        assert.notEqual(roles[team][role], THIRD);
      }
    }
    host.toSetup();
    t.run(ROUND_TRIP);
    assert.equal(at(t.sessions, GUEST).lobby().playing, false);
  });

  it("brings a reloaded cat back into the running match", () => {
    const t = table();
    t.run(1);
    at(t.sessions, HOST).start();
    t.run(ONE_SECOND_FRAMES * MATCH_START_SECONDS);
    const reloaded = new Session({
      net: t.network.net(GUEST),
      random: () => HALF,
      clock: t.clock.now,
    });
    t.run(ONE_SECOND_FRAMES);
    assert.equal(reloaded.lobby().playing, false);

    t.network.rejoin(GUEST);
    t.run(ONE_SECOND_FRAMES);

    assert.ok(reloaded.lobby().playing);
    assert.equal(reloaded.snapshot()?.phase, Phase.Fishing);
  });
});

const MATCH_START_SECONDS = 4;
