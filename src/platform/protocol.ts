import * as Game from "#/src/kit/game.ts";
import * as Lobby from "#/src/platform/lobby.ts";

export const VERSION = 1;

export enum ByeReason {
  Full = "full",
  Version = "version",
}

export type HostMessage =
  | { readonly type: "welcome"; readonly slot: number }
  | { readonly type: "lobby"; readonly lobby: Lobby.State }
  | { readonly type: "pong"; readonly time: number }
  | { readonly type: "bye"; readonly reason: ByeReason };

export type GuestMessage =
  | { readonly type: "hello"; readonly name: string; readonly version: number }
  | { readonly type: "ping"; readonly time: number };

const MAX_ID_LENGTH = 64;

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
      return typeof data["name"] === "string" && isNumber(data["version"])
        ? {
            type: "hello",
            name: Lobby.cleanName(data["name"]),
            version: data["version"],
          }
        : null;
    }
    case "ping": {
      return isNumber(data["time"])
        ? { type: "ping", time: data["time"] }
        : null;
    }
    default: {
      return null;
    }
  }
}

function parseLobby(data: unknown): Lobby.State | null {
  if (
    !isRecord(data) ||
    !Array.isArray(data["players"]) ||
    !isNumber(data["played"]) ||
    !isGameId(data["game"])
  ) {
    return null;
  }
  const players = data["players"].map(parsePlayer);
  const match = data["match"] === null ? null : parseMatch(data["match"]);
  if (
    players.some((entry) => entry === null) ||
    (match === null && data["match"] !== null)
  ) {
    return null;
  }
  return {
    players: players.filter((entry) => entry !== null),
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
