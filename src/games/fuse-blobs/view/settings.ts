export interface Settings {
  readonly muted: boolean;
}

const KEY = "fuse-blobs-settings";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function load(): Settings {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return { muted: isRecord(stored) && stored["muted"] === true };
  } catch {
    return { muted: false };
  }
}

export function save(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}
