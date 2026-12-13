import * as Lobby from "#/src/session/lobby.ts";

export interface Settings {
  readonly name: string;
  readonly color: number;
  readonly muted: boolean;
}

const KEY = "fuse-blobs-settings";

const NAMES = ["Blobby", "Squish", "Bean", "Gummy", "Jelly", "Wobble", "Dot"];

function randomSettings(): Settings {
  return {
    name: NAMES[Math.floor(Math.random() * NAMES.length)] ?? "Blob",
    color: Math.floor(Math.random() * Lobby.COLORS),
    muted: false,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function load(): Settings {
  const fallback = randomSettings();
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!isRecord(stored)) {
      return fallback;
    }
    const { name, color, muted } = stored;
    return {
      name: typeof name === "string" ? Lobby.cleanName(name) : fallback.name,
      color:
        Number.isInteger(color) &&
        Number(color) >= 0 &&
        Number(color) < Lobby.COLORS
          ? Number(color)
          : fallback.color,
      muted: muted === true,
    };
  } catch {
    return fallback;
  }
}

export function save(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}
