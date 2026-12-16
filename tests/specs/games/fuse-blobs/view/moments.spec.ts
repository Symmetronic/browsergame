import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import * as Host from "#/src/games/fuse-blobs/session/host.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Moments from "#/src/games/fuse-blobs/view/moments.ts";
import { createGameNetwork } from "#/tests/utils/game-network.ts";
import { ManualClock } from "#/tests/utils/network.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 5;

const FRAME_MS = 16;

const MS_PER_SECOND = 1000;

const COUNTDOWN_MS = (Match.COUNTDOWN_TICKS * MS_PER_SECOND) / Round.TICK_RATE;

const FUSE_MS = (Round.FUSE_TICKS * MS_PER_SECOND) / Round.TICK_RATE;

const FIRST_COUNT = 3;

const VICTIM = 1;

interface Recording {
  readonly session: Session.Session;
  readonly moments: Moments.Moment[];
  readonly run: (milliseconds: number) => Session.View;
}

function record(): Recording {
  const clock = new ManualClock();
  const network = createGameNetwork([{ slot: 0, name: "Me" }], 0);
  const session = Host.create({
    net: network.net(0),
    clock: clock.now,
    seed: SEED,
  });
  session.controls?.start();
  const moments: Moments.Moment[] = [];
  let previous: Session.View | null = null;
  function run(milliseconds: number): Session.View {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += FRAME_MS) {
      session.advance(clock.advance(FRAME_MS));
      const view = session.view(clock.now());
      if (view !== null) {
        moments.push(...Moments.between(previous, view));
        previous = view;
      }
    }
    const view = session.view(clock.now());
    assert.ok(view);
    return view;
  }
  return { session, moments, run };
}

function types(moments: readonly Moments.Moment[]): string[] {
  return moments.map((moment) => moment.type);
}

describe("Moments", () => {
  it("announce a new round with a countdown and a go", () => {
    const recording = record();
    recording.run(COUNTDOWN_MS + MS_PER_SECOND);
    const seen = types(recording.moments);
    assert.equal(seen[0], "round-started");
    assert.deepEqual(
      recording.moments
        .filter((moment) => moment.type === "countdown")
        .map((moment) => moment.count),
      [FIRST_COUNT, FIRST_COUNT - 1, FIRST_COUNT - 1 - 1],
    );
    assert.equal(seen.filter((type) => type === "go").length, 1);
  });

  it("report a placed bomb and its explosion exactly once", () => {
    const recording = record();
    recording.run(COUNTDOWN_MS + MS_PER_SECOND);
    recording.moments.length = 0;
    recording.session.bomb();
    recording.run(FUSE_MS + MS_PER_SECOND);
    const placed = recording.moments.filter(
      (moment) => moment.type === "bomb-placed" && moment.slot === 0,
    );
    assert.equal(placed.length, 1);
    const explosions = recording.moments.filter(
      (moment) =>
        moment.type === "exploded" &&
        placed.some(
          (bomb) =>
            bomb.type === "bomb-placed" && bomb.cell === moment.blast.cell,
        ),
    );
    assert.equal(explosions.length, 1);
  });

  it("report a player who stopped being alive", () => {
    const recording = record();
    const before = recording.run(COUNTDOWN_MS + MS_PER_SECOND);
    const after: Session.View = {
      ...before,
      round: {
        ...before.round,
        players: before.round.players.map((player) =>
          player.slot === VICTIM ? { ...player, alive: false } : player,
        ),
      },
    };
    const eliminated = Moments.between(before, after).filter(
      (moment) => moment.type === "eliminated",
    );
    assert.deepEqual(
      eliminated.map((moment) => moment.slot),
      [VICTIM],
    );
  });

  it("stay quiet when nothing changed", () => {
    const recording = record();
    const view = recording.run(COUNTDOWN_MS + MS_PER_SECOND);
    assert.deepEqual(Moments.between(view, view), []);
  });
});
