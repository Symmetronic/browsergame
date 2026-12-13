import { Bot } from "#/src/game/bot.ts";
import { Simulation } from "#/src/game/simulation.ts";
import type { PeerLink } from "#/src/net/peer-link.ts";
import { Protocol } from "#/src/net/protocol.ts";

export interface Session {
  readonly localSide: Simulation.Side;
  readonly update: (dt: number, targetX: number) => Session.Frame;
  readonly requestRematch: () => void;
  readonly latency: () => number | null;
  readonly close: () => void;
}

export declare namespace Session {
  interface Frame {
    readonly state: Simulation.MatchState;
    readonly events: readonly Simulation.MatchEvent[];
    readonly rematchVotes: readonly Simulation.Side[];
  }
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
  state: Simulation.MatchState,
  side: Simulation.Side,
  targetX: number,
  dt: number,
): Simulation.MatchState {
  return Simulation.withPaddle(
    state,
    side,
    Simulation.approach(state.paddles[side], targetX, PLAYER_PADDLE_SPEED, dt),
  );
}

function createRematchVotes(onAgreed: () => void): {
  readonly cast: (side: Simulation.Side) => void;
  readonly current: () => readonly Simulation.Side[];
} {
  const votes = new Set<Simulation.Side>();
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

function createBot(difficulty: Bot.Difficulty): Session {
  const localSide: Simulation.Side = "south";
  const botSide = Simulation.opponentOf(localSide);
  let bot = Bot.create(difficulty, botSide);
  let state = Simulation.createMatch();

  return {
    localSide,
    update(dt, targetX) {
      state = moveLocalPaddle(state, localSide, targetX, dt);
      state = Simulation.withPaddle(state, botSide, bot.move(state, dt));
      const result = Simulation.step(state, dt);
      state = result.state;
      return { state, events: result.events, rematchVotes: [] };
    },
    requestRematch() {
      bot = Bot.create(difficulty, botSide);
      state = Simulation.createMatch();
    },
    latency: () => null,
    close: () => undefined,
  };
}

function createHost(link: PeerLink): Session {
  const localSide: Simulation.Side = "south";
  const guestSide = Simulation.opponentOf(localSide);
  let state = Simulation.createMatch();
  let guestX = state.paddles[guestSide];
  let unsentEvents: Simulation.MatchEvent[] = [];
  let untilSend = 0;
  let latency: number | null = null;
  const rematch = createRematchVotes(() => {
    state = Simulation.createMatch();
  });

  function send(message: Protocol.HostMessage): void {
    link.send(message);
  }

  function handle(message: Protocol.GuestMessage): void {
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
    const message = Protocol.parseGuestMessage(data);
    if (message !== null) {
      handle(message);
    }
  });

  return {
    localSide,
    update(dt, targetX) {
      state = moveLocalPaddle(state, localSide, targetX, dt);
      state = Simulation.withPaddle(state, guestSide, guestX);
      const result = Simulation.step(state, dt);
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

function predictBall(
  snapshot: Simulation.MatchState,
  age: number,
): Simulation.Ball {
  if (snapshot.phase !== "playing") {
    return snapshot.ball;
  }
  const predicted = Simulation.step(snapshot, age).state;
  return predicted.phase === "playing" ? predicted.ball : snapshot.ball;
}

interface Offset {
  readonly x: number;
  readonly y: number;
}

const NO_OFFSET: Offset = { x: 0, y: 0 };

function offsetBetween(from: Simulation.Ball, to: Simulation.Ball): Offset {
  return { x: from.x - to.x, y: from.y - to.y };
}

function shifted(ball: Simulation.Ball, offset: Offset): Simulation.Ball {
  return { ...ball, x: ball.x + offset.x, y: ball.y + offset.y };
}

function createGuest(link: PeerLink): Session {
  const localSide: Simulation.Side = "north";
  const hostSide = Simulation.opponentOf(localSide);
  let snapshot = Simulation.createMatch();
  let snapshotAge = 0;
  let pendingEvents: Simulation.MatchEvent[] = [];
  let rematchVotes: readonly Simulation.Side[] = [];
  let shown = snapshot;
  let ballOffset = NO_OFFSET;
  let localX = snapshot.paddles[localSide];
  let untilSend = 0;
  let untilPing = 0;
  let latency: number | null = null;

  function send(message: Protocol.GuestMessage): void {
    link.send(message);
  }

  function handle(message: Protocol.HostMessage): void {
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
    const message = Protocol.parseHostMessage(data);
    if (message !== null) {
      handle(message);
    }
  });

  return {
    localSide,
    update(dt, targetX) {
      snapshotAge += dt;
      localX = Simulation.approach(localX, targetX, PLAYER_PADDLE_SPEED, dt);
      const factor = smoothingFactor(dt);
      const hostX =
        shown.paddles[hostSide] +
        (snapshot.paddles[hostSide] - shown.paddles[hostSide]) * factor;
      ballOffset = {
        x: ballOffset.x * (1 - factor),
        y: ballOffset.y * (1 - factor),
      };
      const current = Simulation.withPaddle(snapshot, localSide, localX);
      shown = Simulation.withPaddle(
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

export const Session = { createBot, createHost, createGuest } as const;
