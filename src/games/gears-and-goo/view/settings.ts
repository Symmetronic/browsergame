import { Tip } from "#/src/games/gears-and-goo/view/tips.ts";

export interface Settings {
  readonly effects: boolean;
  readonly music: boolean;
  readonly tips: boolean;
  readonly seen: readonly Tip[];
}

const KEY = "gears-and-goo-settings";
const DEFAULTS: Settings = { effects: true, music: true, tips: true, seen: [] };
const TIPS: readonly string[] = Object.values(Tip);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function isTip(value: unknown): value is Tip {
  return typeof value === "string" && TIPS.includes(value);
}

export function load(): Settings {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!isRecord(stored)) {
      return DEFAULTS;
    }
    const seen = stored["seen"];
    return {
      effects: flag(stored["effects"], DEFAULTS.effects),
      music: flag(stored["music"], DEFAULTS.music),
      tips: flag(stored["tips"], DEFAULTS.tips),
      seen: Array.isArray(seen) ? seen.filter(isTip) : [],
    };
  } catch {
    return DEFAULTS;
  }
}

export function save(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}
