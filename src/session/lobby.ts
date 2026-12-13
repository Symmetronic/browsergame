import * as Arena from "#/src/game/arena.ts";
import * as Bot from "#/src/game/bot.ts";

export const COLORS = 8;

export const NAME_LENGTH = 12;

export const MIN_PLAYERS = 2;

export enum Kind {
  Human = "human",
  Bot = "bot",
}

export interface Participant {
  readonly slot: number;
  readonly name: string;
  readonly color: number;
  readonly kind: Kind;
  readonly difficulty: Bot.Difficulty;
}

export interface State {
  readonly participants: readonly Participant[];
  readonly arena: Arena.Id | null;
}

const BOT_NAMES = [
  "Pip",
  "Zed",
  "Mochi",
  "Bun",
  "Taro",
  "Nori",
  "Puff",
  "Kiwi",
];

export function create(): State {
  return { participants: [], arena: null };
}

export function isFull(state: State): boolean {
  return state.participants.length >= Arena.MAX_PLAYERS;
}

export function participant(state: State, slot: number): Participant | null {
  return state.participants.find((entry) => entry.slot === slot) ?? null;
}

export function cleanName(name: string): string {
  const cleaned = name
    .replaceAll(/[\p{C}<>]/gu, "")
    .trim()
    .slice(0, NAME_LENGTH);
  return cleaned === "" ? "Blob" : cleaned;
}

export function addHuman(
  state: State,
  name: string,
  color: number,
): { state: State; slot: number } | null {
  const slot = freeSlot(state);
  if (slot === null) {
    return null;
  }
  const entry: Participant = {
    slot,
    name: cleanName(name),
    color: freeColor(state, color),
    kind: Kind.Human,
    difficulty: Bot.Difficulty.Normal,
  };
  return {
    state: { ...state, participants: [...state.participants, entry] },
    slot,
  };
}

export function addBot(state: State, difficulty: Bot.Difficulty): State {
  const slot = freeSlot(state);
  if (slot === null) {
    return state;
  }
  const taken = new Set(state.participants.map((entry) => entry.name));
  const name =
    BOT_NAMES.find((candidate) => !taken.has(candidate)) ??
    `Bot ${String(slot)}`;
  const entry: Participant = {
    slot,
    name,
    color: freeColor(state, slot),
    kind: Kind.Bot,
    difficulty,
  };
  return { ...state, participants: [...state.participants, entry] };
}

export function remove(state: State, slot: number): State {
  return {
    ...state,
    participants: state.participants.filter((entry) => entry.slot !== slot),
  };
}

export function replaceWithBot(state: State, slot: number): State {
  return update(state, slot, (entry) => ({
    ...entry,
    kind: Kind.Bot,
    difficulty: Bot.Difficulty.Normal,
  }));
}

export function takeOverBot(
  state: State,
  name: string,
  color: number,
): { state: State; slot: number } | null {
  const bot = state.participants.find((entry) => entry.kind === Kind.Bot);
  if (bot === undefined) {
    return null;
  }
  const without = remove(state, bot.slot);
  return {
    state: update(state, bot.slot, () => ({
      slot: bot.slot,
      name: cleanName(name),
      color: freeColor(without, color),
      kind: Kind.Human,
      difficulty: Bot.Difficulty.Normal,
    })),
    slot: bot.slot,
  };
}

export function setDifficulty(
  state: State,
  slot: number,
  difficulty: Bot.Difficulty,
): State {
  return update(state, slot, (entry) =>
    entry.kind === Kind.Bot ? { ...entry, difficulty } : entry,
  );
}

export function setArena(state: State, arena: Arena.Id | null): State {
  return { ...state, arena };
}

export function canStart(state: State): boolean {
  return state.participants.length >= MIN_PLAYERS;
}

function update(
  state: State,
  slot: number,
  change: (entry: Participant) => Participant,
): State {
  return {
    ...state,
    participants: state.participants.map((entry) =>
      entry.slot === slot ? change(entry) : entry,
    ),
  };
}

function freeSlot(state: State): number | null {
  for (let slot = 0; slot < Arena.MAX_PLAYERS; slot++) {
    if (!state.participants.some((entry) => entry.slot === slot)) {
      return slot;
    }
  }
  return null;
}

function freeColor(state: State, wanted: number): number {
  const taken = new Set(state.participants.map((entry) => entry.color));
  for (let offset = 0; offset < COLORS; offset++) {
    const color = (((wanted + offset) % COLORS) + COLORS) % COLORS;
    if (!taken.has(color)) {
      return color;
    }
  }
  return 0;
}
