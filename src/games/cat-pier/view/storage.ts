import {
  readWardrobe,
  type Wardrobe,
} from "#/src/games/cat-pier/game/cosmetics.ts";

const KEYS = {
  wardrobe: "cat-pier-wardrobe",
  tips: "cat-pier-tips",
  muted: "cat-pier-muted",
} as const;

function read(key: string): unknown {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return stored;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

export function loadWardrobe(): Wardrobe {
  return readWardrobe(read(KEYS.wardrobe));
}

export function saveWardrobe(wardrobe: Wardrobe): void {
  write(KEYS.wardrobe, wardrobe);
}

export function loadTips(): Set<string> {
  const stored = read(KEYS.tips);
  return new Set(
    Array.isArray(stored)
      ? stored.filter((v): v is string => typeof v === "string")
      : [],
  );
}

export function saveTips(tips: ReadonlySet<string>): void {
  write(KEYS.tips, [...tips]);
}

export function loadMuted(): boolean {
  return read(KEYS.muted) === true;
}

export function saveMuted(muted: boolean): void {
  write(KEYS.muted, muted);
}
