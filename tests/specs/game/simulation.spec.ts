import * as Simulation from "#/src/game/simulation.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAMES_PER_SECOND = 60;

const FRAME = 1 / FRAMES_PER_SECOND;

const SPEED = 8;

const NEAR = 0.3;

const FRACTION = { half: 0.5, quarter: 0.25, paddleEdge: 0.4 } as const;

const MIDDLE = Simulation.FIELD.width * FRACTION.half;

const LEFT_OF_MIDDLE = MIDDLE - Simulation.FIELD.width * FRACTION.quarter;

const MAX_FRAMES = 2000;

const FIXED_RANDOM = (): number => FRACTION.half;

function playing(
  ball: Simulation.Ball,
  base: Simulation.MatchState = Simulation.createMatch(),
): Simulation.MatchState {
  return { ...base, ball, phase: "playing", countdown: 0 };
}

function ballAbove(
  side: "south" | "north",
  x: number,
  vy: number,
): Simulation.Ball {
  const distance = side === "south" ? -1 : 1;
  return { x, y: Simulation.paddleY(side) + distance, vx: 0, vy };
}

function runUntil(
  start: Simulation.MatchState,
  done: (
    state: Simulation.MatchState,
    events: readonly Simulation.MatchEvent[],
  ) => boolean,
): {
  readonly state: Simulation.MatchState;
  readonly events: readonly Simulation.MatchEvent[];
} {
  let state = start;
  const events: Simulation.MatchEvent[] = [];
  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    const result = Simulation.step(state, FRAME, FIXED_RANDOM);
    state = result.state;
    events.push(...result.events);
    if (done(state, events)) {
      return { state, events };
    }
  }
  assert.fail("the expected situation did not occur");
}

function hasEvent(
  events: readonly Simulation.MatchEvent[],
  type: Simulation.MatchEvent["type"],
): boolean {
  return events.some((event) => event.type === type);
}

describe("simulation", () => {
  it("starts a match at 0:0 with the ball resting in the middle until the serve", () => {
    const game = Simulation.createMatch();

    assert.deepEqual(game.score, { south: 0, north: 0 });
    assert.equal(game.phase, "serving");

    const { state } = Simulation.step(
      game,
      Simulation.SERVE_DELAY.firstServe - FRAME,
    );

    assert.equal(state.phase, "serving");
    assert.equal(state.ball.x, MIDDLE);
  });

  it("serves the first ball toward the south player", () => {
    const { state } = Simulation.step(
      Simulation.createMatch(),
      Simulation.SERVE_DELAY.firstServe + FRAME,
      FIXED_RANDOM,
    );

    assert.equal(state.phase, "playing");
    assert.ok(state.ball.vy > 0);
  });

  it("returns a ball that hits a paddle, faster than before", () => {
    const start = playing(ballAbove("south", MIDDLE, SPEED));

    const { state } = runUntil(start, (_, seen) => hasEvent(seen, "paddleHit"));

    assert.ok(state.ball.vy < 0);
    assert.ok(Math.hypot(state.ball.vx, state.ball.vy) > SPEED);
  });

  it("deflects the ball sideways when it hits the edge of a paddle", () => {
    const edge = MIDDLE - Simulation.PADDLE.width * FRACTION.paddleEdge;
    const start = playing(ballAbove("north", edge, -SPEED));

    const { state } = runUntil(start, (_, seen) => hasEvent(seen, "paddleHit"));

    assert.ok(state.ball.vx < 0);
    assert.ok(state.ball.vy > 0);
  });

  it("awards a point to the opponent when a player misses the ball", () => {
    const start = Simulation.withPaddle(
      playing(ballAbove("south", MIDDLE, SPEED)),
      "south",
      Simulation.FIELD.width,
    );

    const { state, events } = runUntil(start, (_, seen) =>
      hasEvent(seen, "score"),
    );

    assert.deepEqual(state.score, { south: 0, north: 1 });
    assert.equal(state.phase, "serving");
    assert.equal(state.receiver, "south");
    assert.ok(events.some((event) => event.type === "score"));
  });

  it("bounces the ball off the side walls", () => {
    const start = playing({
      x: Simulation.BALL_RADIUS + NEAR,
      y: Simulation.FIELD.height * FRACTION.half,
      vx: -SPEED,
      vy: 0,
    });

    const { state } = runUntil(start, (_, seen) => hasEvent(seen, "wallHit"));

    assert.ok(state.ball.vx > 0);
    assert.ok(state.ball.x >= Simulation.BALL_RADIUS);
  });

  it("ends the match when a player reaches the winning score", () => {
    const almostWon = {
      ...Simulation.createMatch(),
      score: { south: 0, north: Simulation.WINNING_SCORE - 1 },
    };
    const start = Simulation.withPaddle(
      playing(ballAbove("south", MIDDLE, SPEED), almostWon),
      "south",
      0,
    );

    const { state, events } = runUntil(start, (_, seen) =>
      hasEvent(seen, "matchOver"),
    );

    assert.equal(state.phase, "over");
    assert.equal(state.winner, "north");
    assert.ok(events.some((event) => event.type === "matchOver"));
    assert.deepEqual(Simulation.step(state, 1).state, state);
  });

  it("keeps paddles inside the field", () => {
    const state = Simulation.withPaddle(
      Simulation.createMatch(),
      "north",
      -Simulation.FIELD.width,
    );

    assert.equal(state.paddles.north, Simulation.PADDLE.width * FRACTION.half);
  });

  it("predicts where a ball lands after bouncing off a wall", () => {
    const start = Simulation.withPaddle(
      playing({ x: LEFT_OF_MIDDLE, y: MIDDLE, vx: -SPEED, vy: SPEED }),
      "south",
      0,
    );
    const predicted = Simulation.predictLandingX(start.ball, "south");

    const { events } = runUntil(start, (_, seen) => hasEvent(seen, "wallHit"));
    const { state } = runUntil(
      start,
      (current) =>
        current.ball.y >=
        Simulation.paddleY("south") - Simulation.PADDLE.height,
    );

    assert.ok(hasEvent(events, "wallHit"));
    assert.ok(predicted !== null);
    assert.ok(Math.abs(state.ball.x - predicted) < NEAR);
    assert.equal(Simulation.predictLandingX(start.ball, "north"), null);
  });
});
