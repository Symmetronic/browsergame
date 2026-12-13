import * as Session from "#/src/game/session.ts";
import * as Simulation from "#/src/game/simulation.ts";
import { createPeerLinkPair } from "#/tests/utils/peer-link-pair.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAMES_PER_SECOND = 60;

const FRAME = 1 / FRAMES_PER_SECOND;

const MAX_SECONDS = 120;

const MAX_FRAMES = MAX_SECONDS * FRAMES_PER_SECOND;

const LEFT_EDGE = Simulation.PADDLE.width;

const RIGHT_EDGE = Simulation.FIELD.width - Simulation.PADDLE.width;

const TOLERANCE = 0.01;

interface Online {
  readonly host: Session.Session;
  readonly guest: Session.Session;
  readonly injectIntoGuest: (message: unknown) => void;
}

function connect(): Online {
  const pair = createPeerLinkPair();
  return {
    host: Session.asHost(pair.host),
    guest: Session.asGuest(pair.guest),
    injectIntoGuest: pair.injectIntoGuest,
  };
}

function playUntil(
  { host, guest }: Online,
  targets: { readonly host: number; readonly guest: number },
  done: (hostFrame: Session.Frame, guestFrame: Session.Frame) => boolean,
): {
  readonly hostEvents: Simulation.MatchEvent[];
  readonly guestEvents: Simulation.MatchEvent[];
} {
  const hostEvents: Simulation.MatchEvent[] = [];
  const guestEvents: Simulation.MatchEvent[] = [];
  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    const hostFrame = host.update(FRAME, targets.host);
    const guestFrame = guest.update(FRAME, targets.guest);
    hostEvents.push(...hostFrame.events);
    guestEvents.push(...guestFrame.events);
    if (done(hostFrame, guestFrame)) {
      return { hostEvents, guestEvents };
    }
  }
  assert.fail("the expected situation did not occur");
}

function scoreEvents(
  events: readonly Simulation.MatchEvent[],
): readonly Simulation.MatchEvent[] {
  return events.filter((event) => event.type === "score");
}

describe("session", () => {
  it("restarts a finished bot match on rematch", () => {
    const session = Session.againstBot("hard");
    let frame = session.update(FRAME, LEFT_EDGE);
    for (
      let index = 0;
      index < MAX_FRAMES && frame.state.phase !== "over";
      index++
    ) {
      frame = session.update(FRAME, LEFT_EDGE);
    }

    assert.equal(frame.state.winner, "north");

    session.requestRematch();

    assert.deepEqual(session.update(FRAME, LEFT_EDGE).state.score, {
      south: 0,
      north: 0,
    });
  });

  it("puts the guest at the north side and the host at the south side", () => {
    const { host, guest } = connect();

    assert.equal(host.localSide, "south");
    assert.equal(guest.localSide, "north");
  });

  it("shows each player's paddle movement to the other", () => {
    const online = connect();

    playUntil(
      online,
      { host: LEFT_EDGE, guest: RIGHT_EDGE },
      (hostFrame, guestFrame) =>
        Math.abs(hostFrame.state.paddles.north - RIGHT_EDGE) < TOLERANCE &&
        Math.abs(guestFrame.state.paddles.south - LEFT_EDGE) < TOLERANCE,
    );
  });

  it("reports every point of the host to the guest exactly once", () => {
    const online = connect();

    const { hostEvents, guestEvents } = playUntil(
      online,
      { host: LEFT_EDGE, guest: Simulation.centerX() },
      (_, guestFrame) => guestFrame.state.phase === "over",
    );

    assert.equal(
      scoreEvents(hostEvents).length,
      scoreEvents(guestEvents).length,
    );
    assert.ok(scoreEvents(guestEvents).length > 0);
  });

  it("starts a rematch only when both players ask for it", () => {
    const online = connect();
    const targets = { host: LEFT_EDGE, guest: Simulation.centerX() };
    playUntil(
      online,
      targets,
      (hostFrame, guestFrame) =>
        hostFrame.state.phase === "over" && guestFrame.state.phase === "over",
    );

    online.guest.requestRematch();
    playUntil(
      online,
      targets,
      (hostFrame, guestFrame) =>
        hostFrame.rematchVotes.includes("north") &&
        guestFrame.rematchVotes.includes("north"),
    );

    assert.equal(online.host.update(FRAME, LEFT_EDGE).state.phase, "over");

    online.host.requestRematch();
    playUntil(
      online,
      targets,
      (hostFrame, guestFrame) =>
        hostFrame.state.phase === "serving" &&
        guestFrame.state.phase === "serving" &&
        guestFrame.rematchVotes.length === 0,
    );
  });

  it("ignores malformed messages from the host", () => {
    const online = connect();

    online.injectIntoGuest({ type: "snapshot", state: "cheating" });
    online.injectIntoGuest(null);

    assert.equal(
      online.guest.update(FRAME, Simulation.centerX()).state.phase,
      "serving",
    );
  });
});
