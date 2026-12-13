import * as Arena from "#/src/game/arena.ts";
import * as Random from "#/src/game/random.ts";
import * as Round from "#/src/game/round.ts";

export const WINS_NEEDED = 3;

const COUNTDOWN_SECONDS = 3;

export const COUNTDOWN_TICKS = COUNTDOWN_SECONDS * Round.TICK_RATE;

const ENDING_SECONDS = 0.6;

export const ENDING_TICKS = Math.round(ENDING_SECONDS * Round.TICK_RATE);

const ROUND_OVER_SECONDS = 3.2;

export const ROUND_OVER_TICKS = Math.round(
  ROUND_OVER_SECONDS * Round.TICK_RATE,
);

const CONTENDERS = 2;

export enum Phase {
  Countdown = "countdown",
  Playing = "playing",
  Ending = "ending",
  RoundOver = "round-over",
  MatchOver = "match-over",
}

export interface State {
  readonly choice: Arena.Id | null;
  readonly slots: readonly number[];
  readonly joining: readonly number[];
  readonly scores: readonly number[];
  readonly phase: Phase;
  readonly phaseTick: number;
  readonly roundNumber: number;
  readonly roundWinner: number | null;
  readonly round: Round.State;
  readonly seed: Random.Seed;
}

export function create(
  slots: readonly number[],
  choice: Arena.Id | null,
  seed: Random.Seed,
): State {
  const { round, seed: next } = newRound(slots, choice, seed);
  return {
    choice,
    slots,
    joining: [],
    scores: Array.from({ length: Arena.MAX_PLAYERS }, () => 0),
    phase: Phase.Countdown,
    phaseTick: 0,
    roundNumber: 1,
    roundWinner: null,
    round,
    seed: next,
  };
}

export function join(state: State, slot: number): State {
  if (state.slots.includes(slot) || state.joining.includes(slot)) {
    return state;
  }
  return { ...state, joining: [...state.joining, slot] };
}

export function champion(state: State): number | null {
  const index = state.scores.findIndex((score) => score >= WINS_NEEDED);
  return index === -1 ? null : index;
}

export function accepts(state: State): boolean {
  return state.phase === Phase.Playing || state.phase === Phase.Ending;
}

export function step(
  state: State,
  inputs: ReadonlyMap<number, Round.Input>,
): State {
  const phaseTick = state.phaseTick + 1;
  switch (state.phase) {
    case Phase.Countdown: {
      return phaseTick >= COUNTDOWN_TICKS
        ? enter(state, Phase.Playing)
        : { ...state, phaseTick };
    }
    case Phase.Playing: {
      const round = Round.step(state.round, inputs);
      const next = { ...state, round, phaseTick };
      return isDecided(next) ? enter(next, Phase.Ending) : next;
    }
    case Phase.Ending: {
      const round = Round.step(state.round, inputs);
      const next = { ...state, round, phaseTick };
      return phaseTick >= ENDING_TICKS ? finishRound(next) : next;
    }
    case Phase.RoundOver: {
      const round = Round.step(state.round, new Map());
      return phaseTick >= ROUND_OVER_TICKS
        ? nextRound(state)
        : { ...state, round, phaseTick };
    }
    case Phase.MatchOver: {
      return state;
    }
  }
}

function enter(state: State, phase: Phase): State {
  return { ...state, phase, phaseTick: 0 };
}

function isDecided(state: State): boolean {
  const needed = Math.min(CONTENDERS, state.round.players.length);
  return Round.alive(state.round).length < needed;
}

function finishRound(state: State): State {
  const survivors = Round.alive(state.round);
  const winner = survivors.length === 1 ? (survivors[0]?.slot ?? null) : null;
  const scores = state.scores.map((score, slot) =>
    slot === winner ? score + 1 : score,
  );
  const next = { ...state, scores, roundWinner: winner };
  return enter(
    next,
    champion(next) === null ? Phase.RoundOver : Phase.MatchOver,
  );
}

function nextRound(state: State): State {
  const slots = [...state.slots, ...state.joining].slice(0, Arena.MAX_PLAYERS);
  const { round, seed } = newRound(slots, state.choice, state.seed);
  return {
    ...state,
    slots,
    joining: [],
    phase: Phase.Countdown,
    phaseTick: 0,
    roundNumber: state.roundNumber + 1,
    roundWinner: null,
    round,
    seed,
  };
}

function newRound(
  slots: readonly number[],
  choice: Arena.Id | null,
  seed: Random.Seed,
): { round: Round.State; seed: Random.Seed } {
  const pick = Random.integer(seed, Arena.IDS.length);
  const id = choice ?? Arena.IDS[pick.value] ?? Arena.Id.Classic;
  const layoutSeed = Random.next(pick.seed);
  const roundSeed = Random.next(layoutSeed.seed);
  const order = shuffle(slots, roundSeed.seed);
  const layout = Arena.create(id, slots.length, layoutSeed.seed);
  return {
    round: Round.create(layout, order.items, order.seed),
    seed: order.seed,
  };
}

function shuffle(
  items: readonly number[],
  seed: Random.Seed,
): { items: number[]; seed: Random.Seed } {
  const result = [...items];
  let state = seed;
  for (let index = result.length - 1; index > 0; index--) {
    const draw = Random.integer(state, index + 1);
    state = draw.seed;
    const swap = result[draw.value];
    const current = result[index];
    if (swap !== undefined && current !== undefined) {
      result[index] = swap;
      result[draw.value] = current;
    }
  }
  return { items: result, seed: state };
}
