export declare namespace Simulation {
  type Side = "south" | "north";

  interface Ball {
    readonly x: number;
    readonly y: number;
    readonly vx: number;
    readonly vy: number;
  }

  type Phase = "serving" | "playing" | "over";

  interface MatchState {
    readonly ball: Ball;
    readonly paddles: Readonly<Record<Side, number>>;
    readonly score: Readonly<Record<Side, number>>;
    readonly phase: Phase;
    readonly countdown: number;
    readonly winner: Side | null;
    readonly receiver: Side;
  }

  type MatchEvent =
    | { readonly type: "paddleHit"; readonly side: Side; readonly x: number }
    | { readonly type: "wallHit"; readonly x: number; readonly y: number }
    | { readonly type: "score"; readonly side: Side }
    | { readonly type: "matchOver"; readonly winner: Side };

  interface StepResult {
    readonly state: MatchState;
    readonly events: readonly MatchEvent[];
  }

  type Random = () => number;
}

type Side = Simulation.Side;

type Ball = Simulation.Ball;

type MatchState = Simulation.MatchState;

type MatchEvent = Simulation.MatchEvent;

type StepResult = Simulation.StepResult;

type Random = Simulation.Random;

const FIELD = { width: 9, height: 16 } as const;

const PADDLE = { width: 2, height: 0.35, inset: 1.2 } as const;

const BALL_RADIUS = 0.22;

const WINNING_SCORE = 7;

const SERVE_DELAY = { firstServe: 3, afterPoint: 1.5 } as const;

const BALL_SPEED = { serve: 8, max: 20, gainPerHit: 1.06 } as const;

const DEGREES_PER_HALF_TURN = 180;

const MAX_BOUNCE_ANGLE_DEGREES = 60;

const MAX_SERVE_ANGLE_DEGREES = 30;

const SUBSTEPS_PER_SECOND = 240;

const HALF = 0.5;

function radians(degrees: number): number {
  return (degrees * Math.PI) / DEGREES_PER_HALF_TURN;
}

function mirror(value: number, axis: number): number {
  return axis + (axis - value);
}

const OPPONENT: Readonly<Record<Side, Side>> = {
  south: "north",
  north: "south",
};

function opponentOf(side: Side): Side {
  return OPPONENT[side];
}

function paddleY(side: Side): number {
  return side === "south" ? FIELD.height - PADDLE.inset : PADDLE.inset;
}

function clampPaddleX(x: number): number {
  const half = PADDLE.width * HALF;
  return Math.min(FIELD.width - half, Math.max(half, x));
}

function approach(
  current: number,
  target: number,
  maxSpeed: number,
  dt: number,
): number {
  const maxDistance = maxSpeed * dt;
  const distance = target - current;
  if (Math.abs(distance) <= maxDistance) {
    return clampPaddleX(target);
  }
  return clampPaddleX(current + Math.sign(distance) * maxDistance);
}

function centeredBall(): Ball {
  return { x: centerX(), y: FIELD.height * HALF, vx: 0, vy: 0 };
}

function createMatch(): MatchState {
  const center = centerX();
  return {
    ball: centeredBall(),
    paddles: { south: center, north: center },
    score: { south: 0, north: 0 },
    phase: "serving",
    countdown: SERVE_DELAY.firstServe,
    winner: null,
    receiver: "south",
  };
}

function withPaddle(state: MatchState, side: Side, x: number): MatchState {
  return { ...state, paddles: { ...state.paddles, [side]: clampPaddleX(x) } };
}

function serveToward(receiver: Side, random: Random): Ball {
  const spread = random() - HALF;
  const angle =
    spread * radians(MAX_SERVE_ANGLE_DEGREES + MAX_SERVE_ANGLE_DEGREES);
  const direction = receiver === "south" ? 1 : -1;
  return {
    ...centeredBall(),
    vx: Math.sin(angle) * BALL_SPEED.serve,
    vy: Math.cos(angle) * BALL_SPEED.serve * direction,
  };
}

function bounceOffWalls(ball: Ball, events: MatchEvent[]): Ball {
  const minX = BALL_RADIUS;
  const maxX = FIELD.width - BALL_RADIUS;
  if (ball.x < minX && ball.vx < 0) {
    events.push({ type: "wallHit", x: minX, y: ball.y });
    return { ...ball, x: mirror(ball.x, minX), vx: -ball.vx };
  }
  if (ball.x > maxX && ball.vx > 0) {
    events.push({ type: "wallHit", x: maxX, y: ball.y });
    return { ...ball, x: mirror(ball.x, maxX), vx: -ball.vx };
  }
  return ball;
}

function paddleFaceY(side: Side): number {
  const offset = PADDLE.height * HALF + BALL_RADIUS;
  return side === "south" ? paddleY(side) - offset : paddleY(side) + offset;
}

function isApproaching(ball: Ball, side: Side): boolean {
  return side === "south" ? ball.vy > 0 : ball.vy < 0;
}

function hasCrossedFace(previous: Ball, next: Ball, side: Side): boolean {
  const face = paddleFaceY(side);
  return side === "south"
    ? previous.y <= face && next.y >= face
    : previous.y >= face && next.y <= face;
}

function bounceOffPaddle(
  previous: Ball,
  next: Ball,
  side: Side,
  paddleX: number,
  events: MatchEvent[],
): Ball {
  if (!isApproaching(next, side) || !hasCrossedFace(previous, next, side)) {
    return next;
  }
  const reach = PADDLE.width * HALF + BALL_RADIUS;
  const offset = (next.x - paddleX) / reach;
  if (Math.abs(offset) > 1) {
    return next;
  }
  const speed = Math.min(
    Math.hypot(next.vx, next.vy) * BALL_SPEED.gainPerHit,
    BALL_SPEED.max,
  );
  const angle = offset * radians(MAX_BOUNCE_ANGLE_DEGREES);
  const direction = side === "south" ? -1 : 1;
  const face = paddleFaceY(side);
  events.push({ type: "paddleHit", side, x: next.x });
  return {
    x: next.x,
    y: mirror(next.y, face),
    vx: Math.sin(angle) * speed,
    vy: Math.cos(angle) * speed * direction,
  };
}

function scorerOf(ball: Ball): Side | null {
  if (ball.y - BALL_RADIUS > FIELD.height) {
    return "north";
  }
  if (ball.y + BALL_RADIUS < 0) {
    return "south";
  }
  return null;
}

function moveBall(state: MatchState, dt: number, events: MatchEvent[]): Ball {
  const { ball } = state;
  const moved = bounceOffWalls(
    { ...ball, x: ball.x + ball.vx * dt, y: ball.y + ball.vy * dt },
    events,
  );
  const afterSouth = bounceOffPaddle(
    ball,
    moved,
    "south",
    state.paddles.south,
    events,
  );
  return bounceOffPaddle(
    ball,
    afterSouth,
    "north",
    state.paddles.north,
    events,
  );
}

function awardPoint(
  state: MatchState,
  scorer: Side,
  events: MatchEvent[],
): MatchState {
  const score = { ...state.score, [scorer]: state.score[scorer] + 1 };
  events.push({ type: "score", side: scorer });
  if (score[scorer] >= WINNING_SCORE) {
    events.push({ type: "matchOver", winner: scorer });
    return {
      ...state,
      ball: centeredBall(),
      score,
      phase: "over",
      countdown: 0,
      winner: scorer,
      receiver: opponentOf(scorer),
    };
  }
  return {
    ...state,
    ball: centeredBall(),
    score,
    phase: "serving",
    countdown: SERVE_DELAY.afterPoint,
    receiver: opponentOf(scorer),
  };
}

function substep(
  state: MatchState,
  dt: number,
  random: Random,
  events: MatchEvent[],
): MatchState {
  switch (state.phase) {
    case "over": {
      return state;
    }
    case "serving": {
      const countdown = state.countdown - dt;
      if (countdown > 0) {
        return { ...state, countdown };
      }
      return {
        ...state,
        ball: serveToward(state.receiver, random),
        phase: "playing",
        countdown: 0,
      };
    }
    case "playing": {
      const ball = moveBall(state, dt, events);
      const scorer = scorerOf(ball);
      return scorer === null
        ? { ...state, ball }
        : awardPoint({ ...state, ball }, scorer, events);
    }
  }
}

function step(
  state: MatchState,
  dt: number,
  random: Random = Math.random,
): StepResult {
  const events: MatchEvent[] = [];
  let next = state;
  let remaining = dt;
  while (remaining > 0) {
    const slice = Math.min(remaining, 1 / SUBSTEPS_PER_SECOND);
    next = substep(next, slice, random, events);
    remaining -= slice;
  }
  return { state: next, events };
}

function predictLandingX(ball: Ball, side: Side): number | null {
  if (!isApproaching(ball, side)) {
    return null;
  }
  const time = (paddleFaceY(side) - ball.y) / ball.vy;
  const unfolded = ball.x + ball.vx * time - BALL_RADIUS;
  const span = FIELD.width - BALL_RADIUS - BALL_RADIUS;
  const period = span + span;
  const wrapped = ((unfolded % period) + period) % period;
  const folded = wrapped > span ? period - wrapped : wrapped;
  return folded + BALL_RADIUS;
}

function centerX(): number {
  return FIELD.width * HALF;
}

export const Simulation = {
  FIELD,
  PADDLE,
  BALL_RADIUS,
  WINNING_SCORE,
  SERVE_DELAY,
  opponentOf,
  paddleY,
  approach,
  createMatch,
  withPaddle,
  step,
  predictLandingX,
  centerX,
} as const;
