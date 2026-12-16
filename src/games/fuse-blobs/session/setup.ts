import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import type * as Game from "#/src/kit/game.ts";

export const MIN_PLAYERS = 2;

export const NAME_LENGTH = 12;

const STARTING_PLAYERS = 4;

export enum Kind {
  Human = "human",
  Bot = "bot",
}

export interface Participant {
  readonly slot: number;
  readonly name: string;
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

export function create(players: readonly Game.Player[]): State {
  let state: State = {
    participants: players
      .filter((player) => player.slot >= 0 && player.slot < Arena.MAX_PLAYERS)
      .map((player) => ({
        slot: player.slot,
        name: cleanName(player.name),
        kind: Kind.Human,
        difficulty: Bot.Difficulty.Normal,
      }))
      .toSorted((first, second) => first.slot - second.slot),
    arena: null,
  };
  while (state.participants.length < STARTING_PLAYERS) {
    state = addBot(state, Bot.Difficulty.Normal);
  }
  return state;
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

export function addBot(state: State, difficulty: Bot.Difficulty): State {
  const slot = freeSlot(state);
  if (slot === null) {
    return state;
  }
  const taken = new Set(state.participants.map((entry) => entry.name));
  const name =
    BOT_NAMES.find((candidate) => !taken.has(candidate)) ??
    `Bot ${String(slot)}`;
  const entry: Participant = { slot, name, kind: Kind.Bot, difficulty };
  return {
    ...state,
    participants: [...state.participants, entry].toSorted(
      (first, second) => first.slot - second.slot,
    ),
  };
}

export function removeBot(state: State, slot: number): State {
  return {
    ...state,
    participants: state.participants.filter(
      (entry) => entry.slot !== slot || entry.kind !== Kind.Bot,
    ),
  };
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
