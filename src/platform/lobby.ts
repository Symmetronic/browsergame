import * as Game from "#/src/kit/game.ts";

export const NAME_LENGTH = 12;

export const HOST_SLOT = 0;

export interface Match {
  readonly number: number;
  readonly game: string;
  readonly slots: readonly number[];
}

export interface State {
  readonly players: readonly Game.Player[];
  readonly away: readonly number[];
  readonly game: string | null;
  readonly match: Match | null;
  readonly played: number;
}

export function create(game: string | null): State {
  return { players: [], away: [], game, match: null, played: 0 };
}

export function cleanName(name: string): string {
  const cleaned = name
    .replaceAll(/[\p{C}<>]/gu, "")
    .trim()
    .slice(0, NAME_LENGTH);
  return cleaned === "" ? "Player" : cleaned;
}

export function isFull(state: State): boolean {
  return state.players.length >= Game.MAX_PLAYERS;
}

export function player(state: State, slot: number): Game.Player | null {
  return state.players.find((entry) => entry.slot === slot) ?? null;
}

export function join(
  state: State,
  name: string,
): { state: State; slot: number } | null {
  const slot = freeSlot(state);
  if (slot === null) {
    return null;
  }
  const players = [...state.players, { slot, name: cleanName(name) }];
  return {
    state: {
      ...state,
      players: players.toSorted((first, second) => first.slot - second.slot),
    },
    slot,
  };
}

export function leave(state: State, slot: number): State {
  return {
    ...state,
    players: state.players.filter((entry) => entry.slot !== slot),
    away: state.away.filter((entry) => entry !== slot),
  };
}

export function markAway(state: State, slot: number): State {
  return player(state, slot) === null || state.away.includes(slot)
    ? state
    : { ...state, away: [...state.away, slot] };
}

export function markBack(state: State, slot: number): State {
  return state.away.includes(slot)
    ? { ...state, away: state.away.filter((entry) => entry !== slot) }
    : state;
}

export function isAway(state: State, slot: number): boolean {
  return state.away.includes(slot);
}

export function awayPlayers(state: State): readonly Game.Player[] {
  return state.players.filter((entry) => isAway(state, entry.slot));
}

export function selectGame(state: State, game: string | null): State {
  return state.match === null ? { ...state, game } : state;
}

export function startMatch(state: State): State {
  if (state.match !== null || state.game === null) {
    return state;
  }
  const number = state.played + 1;
  return {
    ...state,
    played: number,
    match: {
      number,
      game: state.game,
      slots: state.players.map((entry) => entry.slot),
    },
  };
}

export function endMatch(state: State): State {
  return { ...state, match: null };
}

export function plays(state: State, slot: number): boolean {
  return state.match?.slots.includes(slot) === true;
}

export function matchPlayers(state: State): readonly Game.Player[] {
  return state.players.filter((entry) => plays(state, entry.slot));
}

function freeSlot(state: State): number | null {
  for (let slot = 0; slot < Game.MAX_PLAYERS; slot++) {
    if (!state.players.some((entry) => entry.slot === slot)) {
      return slot;
    }
  }
  return null;
}
