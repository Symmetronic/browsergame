import { createBot, type Difficulty } from "#/src/game/bot.ts";
import {
  approach,
  createMatch,
  opponentOf,
  step,
  withPaddle,
  type Ball,
  type MatchEvent,
  type MatchState,
  type Side,
} from "#/src/game/simulation.ts";
import type { PeerLink } from "#/src/net/peer-link.ts";
import {
  parseGuestMessage,
  parseHostMessage,
  type GuestMessage,
  type HostMessage,
} from "#/src/net/protocol.ts";

export interface Frame {
  readonly state: MatchState;
  readonly events: readonly MatchEvent[];
  readonly rematchVotes: readonly Side[];
}

export interface Session {
  readonly localSide: Side;
  readonly update: (dt: number, targetX: number) => Frame;
  readonly requestRematch: () => void;
  readonly latency: () => number | null;
  readonly close: () => void;
}

const PLAYER_PADDLE_SPEED = 32;

const SEND_RATE_PER_SECOND = 30;

const SEND_INTERVAL = 1 / SEND_RATE_PER_SECOND;

const PING_INTERVAL = 1;

const SMOOTHING_PER_SECOND = 18;

function smoothingFactor(dt: number): number {
  return 1 - Math.exp(-SMOOTHING_PER_SECOND * dt);
}

function moveLocalPaddle(
  state: MatchState,
  side: Side,
  targetX: number,
  dt: number,
): MatchState {
  return withPaddle(
    state,
    side,
    approach(state.paddles[side], targetX, PLAYER_PADDLE_SPEED, dt),
  );
}

function createRematchVotes(onAgreed: () => void): {
  readonly cast: (side: Side) => void;
  readonly current: () => readonly Side[];
} {
  const votes = new Set<Side>();
  return {
    cast(side) {
      votes.add(side);
      if (votes.size > 1) {
        votes.clear();
        onAgreed();
      }
    },
    current: () => [...votes],
  };
}

export function createBotSession(difficulty: Difficulty): Session {
  const localSide: Side = "south";
  const botSide = opponentOf(localSide);
  let bot = createBot(difficulty, botSide);
  let state = createMatch();

  return {
    localSide,
    update(dt, targetX) {
      state = moveLocalPaddle(state, localSide, targetX, dt);
      state = withPaddle(state, botSide, bot.move(state, dt));
      const result = step(state, dt);
      state = result.state;
      return { state, events: result.events, rematchVotes: [] };
    },
    requestRematch() {
      bot = createBot(difficulty, botSide);
      state = createMatch();
    },
    latency: () => null,
    close: () => undefined,
  };
}

export function createHostSession(link: PeerLink): Session {
  const localSide: Side = "south";
  const guestSide = opponentOf(localSide);
  let state = createMatch();
  let guestX = state.paddles[guestSide];
  let unsentEvents: MatchEvent[] = [];
  let untilSend = 0;
  let latency: number | null = null;
  const rematch = createRematchVotes(() => {
    state = createMatch();
  });

  function send(message: HostMessage): void {
    link.send(message);
  }

  function handle(message: GuestMessage): void {
    switch (message.type) {
      case "paddle": {
        guestX = message.x;
        break;
      }
      case "rematch": {
        if (state.phase === "over") {
          rematch.cast(guestSide);
        }
        break;
      }
      case "ping": {
        latency = message.latency > 0 ? message.latency : latency;
        send({ type: "pong", sentAt: message.sentAt });
        break;
      }
    }
  }

  link.onMessage((data) => {
    const message = parseGuestMessage(data);
    if (message !== null) {
      handle(message);
    }
  });

  return {
    localSide,
    update(dt, targetX) {
      state = moveLocalPaddle(state, localSide, targetX, dt);
      state = withPaddle(state, guestSide, guestX);
      const result = step(state, dt);
      state = result.state;
      unsentEvents.push(...result.events);
      untilSend -= dt;
      if (untilSend <= 0) {
        untilSend = SEND_INTERVAL;
        send({
          type: "snapshot",
          state,
          events: unsentEvents,
          rematchVotes: rematch.current(),
        });
        unsentEvents = [];
      }
      return { state, events: result.events, rematchVotes: rematch.current() };
    },
    requestRematch() {
      if (state.phase === "over") {
        rematch.cast(localSide);
      }
    },
    latency: () => latency,
    close() {
      link.close();
    },
  };
}

function predictBall(snapshot: MatchState, age: number): Ball {
  if (snapshot.phase !== "playing") {
    return snapshot.ball;
  }
  const predicted = step(snapshot, age).state;
  return predicted.phase === "playing" ? predicted.ball : snapshot.ball;
}

interface Offset {
  readonly x: number;
  readonly y: number;
}

const NO_OFFSET: Offset = { x: 0, y: 0 };

function offsetBetween(from: Ball, to: Ball): Offset {
  return { x: from.x - to.x, y: from.y - to.y };
}

function shifted(ball: Ball, offset: Offset): Ball {
  return { ...ball, x: ball.x + offset.x, y: ball.y + offset.y };
}

export function createGuestSession(link: PeerLink): Session {
  const localSide: Side = "north";
  const hostSide = opponentOf(localSide);
  let snapshot = createMatch();
  let snapshotAge = 0;
  let pendingEvents: MatchEvent[] = [];
  let rematchVotes: readonly Side[] = [];
  let shown = snapshot;
  let ballOffset = NO_OFFSET;
  let localX = snapshot.paddles[localSide];
  let untilSend = 0;
  let untilPing = 0;
  let latency: number | null = null;

  function send(message: GuestMessage): void {
    link.send(message);
  }

  function handle(message: HostMessage): void {
    switch (message.type) {
      case "snapshot": {
        const isSameRally =
          message.state.phase === "playing" && snapshot.phase === "playing";
        snapshot = message.state;
        snapshotAge = 0;
        pendingEvents.push(...message.events);
        rematchVotes = message.rematchVotes;
        ballOffset = isSameRally
          ? offsetBetween(shown.ball, snapshot.ball)
          : NO_OFFSET;
        break;
      }
      case "pong": {
        latency = performance.now() - message.sentAt;
        break;
      }
    }
  }

  link.onMessage((data) => {
    const message = parseHostMessage(data);
    if (message !== null) {
      handle(message);
    }
  });

  return {
    localSide,
    update(dt, targetX) {
      snapshotAge += dt;
      localX = approach(localX, targetX, PLAYER_PADDLE_SPEED, dt);
      const factor = smoothingFactor(dt);
      const hostX =
        shown.paddles[hostSide] +
        (snapshot.paddles[hostSide] - shown.paddles[hostSide]) * factor;
      ballOffset = {
        x: ballOffset.x * (1 - factor),
        y: ballOffset.y * (1 - factor),
      };
      const current = withPaddle(snapshot, localSide, localX);
      shown = withPaddle(
        {
          ...current,
          ball: shifted(predictBall(current, snapshotAge), ballOffset),
        },
        hostSide,
        hostX,
      );
      untilSend -= dt;
      if (untilSend <= 0) {
        untilSend = SEND_INTERVAL;
        send({ type: "paddle", x: localX });
      }
      untilPing -= dt;
      if (untilPing <= 0) {
        untilPing = PING_INTERVAL;
        send({
          type: "ping",
          sentAt: performance.now(),
          latency: latency ?? 0,
        });
      }
      const events = pendingEvents;
      pendingEvents = [];
      return { state: shown, events, rematchVotes };
    },
    requestRematch() {
      if (snapshot.phase === "over") {
        send({ type: "rematch" });
      }
    },
    latency: () => latency,
    close() {
      link.close();
    },
  };
}
