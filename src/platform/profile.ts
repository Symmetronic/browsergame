import * as Lobby from "#/src/platform/lobby.ts";

const KEY = "couch-arcade-name";

const NAMES = ["Pixel", "Comet", "Nova", "Jinx", "Echo", "Ziggy", "Orbit"];

export function loadName(): string {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored !== null) {
      return Lobby.cleanName(stored);
    }
  } catch {
    return randomName();
  }
  return randomName();
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    return;
  }
}

function randomName(): string {
  return NAMES[Math.floor(Math.random() * NAMES.length)] ?? "Player";
}

const TOKEN_KEY = "couch-arcade-token";

const ROOM_KEY = "couch-arcade-room";

const TOKEN_RADIX = 36;

const TOKEN_PARTS = 4;

export function token(): string {
  try {
    const stored = sessionStorage.getItem(TOKEN_KEY);
    if (stored !== null && stored !== "") {
      return stored;
    }
    const created = randomToken();
    sessionStorage.setItem(TOKEN_KEY, created);
    return created;
  } catch {
    return randomToken();
  }
}

export function rememberRoom(roomCode: string): void {
  try {
    sessionStorage.setItem(
      ROOM_KEY,
      JSON.stringify({ roomCode, at: Date.now() }),
    );
  } catch {
    return;
  }
}

export function forgetRoom(): void {
  try {
    sessionStorage.removeItem(ROOM_KEY);
  } catch {
    return;
  }
}

export function recentRoom(maxAge: number): string | null {
  try {
    const parsed: unknown = JSON.parse(
      sessionStorage.getItem(ROOM_KEY) ?? "null",
    );
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "roomCode" in parsed &&
      "at" in parsed &&
      typeof parsed.roomCode === "string" &&
      typeof parsed.at === "number" &&
      Date.now() - parsed.at <= maxAge
    ) {
      return parsed.roomCode;
    }
    return null;
  } catch {
    return null;
  }
}

function randomToken(): string {
  return [...crypto.getRandomValues(new Uint32Array(TOKEN_PARTS))]
    .map((part) => part.toString(TOKEN_RADIX))
    .join("-");
}
