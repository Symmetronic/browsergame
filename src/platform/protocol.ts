import * as Game from "#/src/kit/game.ts";
import * as Lobby from "#/src/platform/lobby.ts";
import type * as Session from "#/src/platform/session.ts";

export const VERSION = 2;

export enum ByeReason {
  Full = "full",
  Version = "version",
  Closed = "closed",
}

export type HostMessage =
  | { readonly type: "welcome"; readonly slot: number }
  | { readonly type: "lobby"; readonly lobby: Lobby.State }
  | { readonly type: "pong"; readonly time: number }
  | { readonly type: "bye"; readonly reason: ByeReason }
  | { readonly type: "quality"; readonly quality: readonly Session.Quality[] };

export type GuestMessage =
  | {
      readonly type: "hello";
      readonly name: string;
      readonly version: number;
      readonly token: string;
    }
  | {
      readonly type: "ping";
      readonly time: number;
      readonly rtt: number | null;
    }
  | { readonly type: "bye" };

const MAX_ID_LENGTH = 64;

const MAX_TOKEN_LENGTH = 64;

export function parseHost(data: unknown): HostMessage | null {
  if (!isRecord(data)) {
    return null;
  }
  switch (data["type"]) {
    case "welcome": {
      return isSlot(data["slot"])
        ? { type: "welcome", slot: data["slot"] }
        : null;
    }
    case "lobby": {
      const lobby = parseLobby(data["lobby"]);
      return lobby === null ? null : { type: "lobby", lobby };
    }
    case "pong": {
      return isNumber(data["time"])
        ? { type: "pong", time: data["time"] }
        : null;
    }
    case "bye": {
      const reason = Object.values(ByeReason).find(
        (candidate) => candidate === data["reason"],
      );
      return reason === undefined ? null : { type: "bye", reason };
    }
    case "quality": {
      return parseQuality(data["quality"]);
    }
    default: {
      return null;
    }
  }
}

export function parseGuest(data: unknown): GuestMessage | null {
  if (!isRecord(data)) {
    return null;
  }
  switch (data["type"]) {
    case "hello": {
      return typeof data["name"] === "string" &&
        isNumber(data["version"]) &&
        isToken(data["token"])
        ? {
            type: "hello",
            name: Lobby.cleanName(data["name"]),
            version: data["version"],
            token: data["token"],
          }
        : null;
    }
    case "ping": {
      return isNumber(data["time"]) &&
        (data["rtt"] === null || isNumber(data["rtt"]))
        ? { type: "ping", time: data["time"], rtt: data["rtt"] }
        : null;
    }
    case "bye": {
      return "reason" in data ? null : { type: "bye" };
    }
    default: {
      return null;
    }
  }
}

function parseQuality(data: unknown): HostMessage | null {
  if (!Array.isArray(data)) {
    return null;
  }
  const entries: unknown[] = data;
  const quality = entries.flatMap((entry) =>
    isRecord(entry) &&
    isSlot(entry["slot"]) &&
    (entry["rtt"] === null || isNumber(entry["rtt"])) &&
    typeof entry["relay"] === "boolean"
      ? [{ slot: entry["slot"], rtt: entry["rtt"], relay: entry["relay"] }]
      : [],
  );
  return quality.length === entries.length
    ? { type: "quality", quality }
    : null;
}

function parseLobby(data: unknown): Lobby.State | null {
  if (
    !isRecord(data) ||
    !Array.isArray(data["players"]) ||
    !Array.isArray(data["away"]) ||
    !isNumber(data["played"]) ||
    !isGameId(data["game"])
  ) {
    return null;
  }
  const players = data["players"].map(parsePlayer);
  const match = data["match"] === null ? null : parseMatch(data["match"]);
  const away: unknown[] = data["away"];
  if (
    !away.every(isSlot) ||
    players.some((entry) => entry === null) ||
    (match === null && data["match"] !== null)
  ) {
    return null;
  }
  return {
    players: players.filter((entry) => entry !== null),
    away,
    game: data["game"],
    match,
    played: data["played"],
  };
}

function parsePlayer(data: unknown): Game.Player | null {
  return isRecord(data) &&
    isSlot(data["slot"]) &&
    typeof data["name"] === "string"
    ? { slot: data["slot"], name: Lobby.cleanName(data["name"]) }
    : null;
}

function parseMatch(data: unknown): Lobby.Match | null {
  if (
    !isRecord(data) ||
    !isNumber(data["number"]) ||
    !isGameId(data["game"]) ||
    data["game"] === null ||
    !Array.isArray(data["slots"])
  ) {
    return null;
  }
  const slots: unknown[] = data["slots"];
  return slots.every(isSlot)
    ? { number: data["number"], game: data["game"], slots }
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isSlot(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    Number(value) >= 0 &&
    Number(value) < Game.MAX_PLAYERS
  );
}

function isGameId(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === "string" && value.length <= MAX_ID_LENGTH)
  );
}

function isToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_TOKEN_LENGTH
  );
}
