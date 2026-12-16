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
