import {
  BALL_RADIUS,
  createMatch,
  FIELD,
  PADDLE,
  paddleY,
  predictLandingX,
  SERVE_DELAY,
  step,
  WINNING_SCORE,
  withPaddle,
  type Ball,
  type MatchEvent,
  type MatchState,
} from "#/src/game/simulation.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAMES_PER_SECOND = 60;

const FRAME = 1 / FRAMES_PER_SECOND;

const SPEED = 8;

const NEAR = 0.3;

const FRACTION = { half: 0.5, quarter: 0.25, paddleEdge: 0.4 } as const;

const MIDDLE = FIELD.width * FRACTION.half;

const LEFT_OF_MIDDLE = MIDDLE - FIELD.width * FRACTION.quarter;

const MAX_FRAMES = 2000;

const FIXED_RANDOM = (): number => FRACTION.half;

function playing(ball: Ball, base: MatchState = createMatch()): MatchState {
  return { ...base, ball, phase: "playing", countdown: 0 };
}

function ballAbove(side: "south" | "north", x: number, vy: number): Ball {
  const distance = side === "south" ? -1 : 1;
  return { x, y: paddleY(side) + distance, vx: 0, vy };
}

function runUntil(
  start: MatchState,
  done: (state: MatchState, events: readonly MatchEvent[]) => boolean,
): { readonly state: MatchState; readonly events: readonly MatchEvent[] } {
  let state = start;
  const events: MatchEvent[] = [];
  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    const result = step(state, FRAME, FIXED_RANDOM);
    state = result.state;
    events.push(...result.events);
    if (done(state, events)) {
      return { state, events };
    }
  }
  assert.fail("the expected situation did not occur");
}

function hasEvent(
  events: readonly MatchEvent[],
  type: MatchEvent["type"],
): boolean {
  return events.some((event) => event.type === type);
}

describe("simulation", () => {
  it("starts a match at 0:0 with the ball resting in the middle until the serve", () => {
    const game = createMatch();

    assert.deepEqual(game.score, { south: 0, north: 0 });
    assert.equal(game.phase, "serving");

    const { state } = step(game, SERVE_DELAY.firstServe - FRAME);

    assert.equal(state.phase, "serving");
    assert.equal(state.ball.x, MIDDLE);
  });

  it("serves the first ball toward the south player", () => {
    const { state } = step(
      createMatch(),
      SERVE_DELAY.firstServe + FRAME,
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
    const edge = MIDDLE - PADDLE.width * FRACTION.paddleEdge;
    const start = playing(ballAbove("north", edge, -SPEED));

    const { state } = runUntil(start, (_, seen) => hasEvent(seen, "paddleHit"));

    assert.ok(state.ball.vx < 0);
    assert.ok(state.ball.vy > 0);
  });

  it("awards a point to the opponent when a player misses the ball", () => {
    const start = withPaddle(
      playing(ballAbove("south", MIDDLE, SPEED)),
      "south",
      FIELD.width,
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
      x: BALL_RADIUS + NEAR,
      y: FIELD.height * FRACTION.half,
      vx: -SPEED,
      vy: 0,
    });

    const { state } = runUntil(start, (_, seen) => hasEvent(seen, "wallHit"));

    assert.ok(state.ball.vx > 0);
    assert.ok(state.ball.x >= BALL_RADIUS);
  });

  it("ends the match when a player reaches the winning score", () => {
    const almostWon = {
      ...createMatch(),
      score: { south: 0, north: WINNING_SCORE - 1 },
    };
    const start = withPaddle(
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
    assert.deepEqual(step(state, 1).state, state);
  });

  it("keeps paddles inside the field", () => {
    const state = withPaddle(createMatch(), "north", -FIELD.width);

    assert.equal(state.paddles.north, PADDLE.width * FRACTION.half);
  });

  it("predicts where a ball lands after bouncing off a wall", () => {
    const start = withPaddle(
      playing({ x: LEFT_OF_MIDDLE, y: MIDDLE, vx: -SPEED, vy: SPEED }),
      "south",
      0,
    );
    const predicted = predictLandingX(start.ball, "south");

    const { events } = runUntil(start, (_, seen) => hasEvent(seen, "wallHit"));
    const { state } = runUntil(
      start,
      (current) => current.ball.y >= paddleY("south") - PADDLE.height,
    );

    assert.ok(hasEvent(events, "wallHit"));
    assert.ok(predicted !== null);
    assert.ok(Math.abs(state.ball.x - predicted) < NEAR);
    assert.equal(predictLandingX(start.ball, "north"), null);
  });
});
