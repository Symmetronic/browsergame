import type { Simulation } from "#/src/game/simulation.ts";

export declare namespace Protocol {
  type GuestMessage =
    | { readonly type: "paddle"; readonly x: number }
    | { readonly type: "rematch" }
    | {
        readonly type: "ping";
        readonly sentAt: number;
        readonly latency: number;
      };

  type HostMessage =
    | {
        readonly type: "snapshot";
        readonly state: Simulation.MatchState;
        readonly events: readonly Simulation.MatchEvent[];
        readonly rematchVotes: readonly Simulation.Side[];
      }
    | { readonly type: "pong"; readonly sentAt: number };
}

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isSide(value: unknown): value is Simulation.Side {
  return value === "south" || value === "north";
}

function isPhase(value: unknown): value is Simulation.Phase {
  return value === "serving" || value === "playing" || value === "over";
}

function parseSideRecord(
  value: unknown,
): Readonly<Record<Simulation.Side, number>> | null {
  if (
    !isFields(value) ||
    !isNumber(value["south"]) ||
    !isNumber(value["north"])
  ) {
    return null;
  }
  return { south: value["south"], north: value["north"] };
}

function parseBall(value: unknown): Simulation.Ball | null {
  if (!isFields(value)) {
    return null;
  }
  const { x, y, vx, vy } = value;
  return isNumber(x) && isNumber(y) && isNumber(vx) && isNumber(vy)
    ? { x, y, vx, vy }
    : null;
}

function parseState(value: unknown): Simulation.MatchState | null {
  if (!isFields(value)) {
    return null;
  }
  const ball = parseBall(value["ball"]);
  const paddles = parseSideRecord(value["paddles"]);
  const score = parseSideRecord(value["score"]);
  const { phase, countdown, winner, receiver } = value;
  if (
    ball === null ||
    paddles === null ||
    score === null ||
    !isPhase(phase) ||
    !isNumber(countdown) ||
    !(winner === null || isSide(winner)) ||
    !isSide(receiver)
  ) {
    return null;
  }
  return { ball, paddles, score, phase, countdown, winner, receiver };
}

function parseEvent(value: unknown): Simulation.MatchEvent | null {
  if (!isFields(value)) {
    return null;
  }
  const { type, side, x, y, winner } = value;
  switch (type) {
    case "paddleHit": {
      return isSide(side) && isNumber(x) ? { type, side, x } : null;
    }
    case "wallHit": {
      return isNumber(x) && isNumber(y) ? { type, x, y } : null;
    }
    case "score": {
      return isSide(side) ? { type, side } : null;
    }
    case "matchOver": {
      return isSide(winner) ? { type, winner } : null;
    }
    default: {
      return null;
    }
  }
}

function parseAll<T>(
  value: unknown,
  parse: (item: unknown) => T | null,
): readonly T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const items: T[] = [];
  for (const item of value) {
    const parsed = parse(item);
    if (parsed === null) {
      return null;
    }
    items.push(parsed);
  }
  return items;
}

function parseGuestMessage(data: unknown): Protocol.GuestMessage | null {
  if (!isFields(data)) {
    return null;
  }
  const { type, x, sentAt, latency } = data;
  switch (type) {
    case "paddle": {
      return isNumber(x) ? { type, x } : null;
    }
    case "rematch": {
      return { type };
    }
    case "ping": {
      return isNumber(sentAt) && isNumber(latency)
        ? { type, sentAt, latency }
        : null;
    }
    default: {
      return null;
    }
  }
}

function parseHostMessage(data: unknown): Protocol.HostMessage | null {
  if (!isFields(data)) {
    return null;
  }
  const { type } = data;
  switch (type) {
    case "snapshot": {
      const state = parseState(data["state"]);
      const events = parseAll(data["events"], parseEvent);
      const rematchVotes = parseAll(data["rematchVotes"], (item) =>
        isSide(item) ? item : null,
      );
      return state !== null && events !== null && rematchVotes !== null
        ? { type, state, events, rematchVotes }
        : null;
    }
    case "pong": {
      const { sentAt } = data;
      return isNumber(sentAt) ? { type, sentAt } : null;
    }
    default: {
      return null;
    }
  }
}

export const Protocol = { parseGuestMessage, parseHostMessage } as const;
