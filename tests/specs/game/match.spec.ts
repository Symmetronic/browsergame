import * as Arena from "#/src/game/arena.ts";
import * as Match from "#/src/game/match.ts";
import * as Round from "#/src/game/round.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 3;

const WINNER = 0;

const LOSER = 1;

const NEWCOMER = 2;

const SLOTS = [WINNER, LOSER];

function advance(state: Match.State, ticks: number): Match.State {
  let current = state;
  for (let tick = 0; tick < ticks; tick++) {
    current = Match.step(current, new Map());
  }
  return current;
}

function playing(): Match.State {
  return advance(
    Match.create(SLOTS, Arena.Id.Classic, SEED),
    Match.COUNTDOWN_TICKS,
  );
}

function eliminate(state: Match.State, slots: readonly number[]): Match.State {
  return {
    ...state,
    round: {
      ...state.round,
      players: state.round.players.map((player) =>
        slots.includes(player.slot) ? { ...player, alive: false } : player,
      ),
    },
  };
}

function finishRound(
  state: Match.State,
  losers: readonly number[],
): Match.State {
  return advance(eliminate(state, losers), 1 + Match.ENDING_TICKS);
}

describe("match", () => {
  it("counts down before players can move", () => {
    const state = Match.create(SLOTS, Arena.Id.Classic, SEED);
    const pushed = Match.step(
      state,
      new Map([[WINNER, { direction: Arena.Direction.Right, bomb: true }]]),
    );

    assert.equal(state.phase, Match.Phase.Countdown);
    assert.ok(!Match.accepts(state));
    assert.deepEqual(pushed.round, state.round);
    assert.equal(playing().phase, Match.Phase.Playing);
  });

  it("awards the round to the last player standing", () => {
    const over = finishRound(playing(), [LOSER]);

    assert.equal(over.phase, Match.Phase.RoundOver);
    assert.equal(over.roundWinner, WINNER);
    assert.equal(over.scores[WINNER], 1);
  });

  it("awards no one when the last players fall together", () => {
    const over = finishRound(playing(), SLOTS);

    assert.equal(over.roundWinner, null);
    assert.ok(over.scores.every((score) => score === 0));
  });

  it("starts the next round in a fresh arena after the break", () => {
    const over = finishRound(playing(), [LOSER]);

    const next = advance(over, Match.ROUND_OVER_TICKS);

    assert.equal(next.phase, Match.Phase.Countdown);
    assert.equal(next.roundNumber, over.roundNumber + 1);
    assert.ok(next.round.players.every((player) => player.alive));
    assert.equal(next.scores[WINNER], 1);
  });

  it("ends the match when a player reaches the winning score", () => {
    let state = playing();
    for (let round = 1; round < Match.WINS_NEEDED; round++) {
      state = advance(
        finishRound(state, [LOSER]),
        Match.ROUND_OVER_TICKS + Match.COUNTDOWN_TICKS,
      );
    }

    const over = finishRound(state, [LOSER]);

    assert.equal(over.phase, Match.Phase.MatchOver);
    assert.equal(Match.champion(over), WINNER);
    assert.deepEqual(advance(over, 1), over);
  });

  it("lets a joining player take part from the next round", () => {
    const joined = Match.join(playing(), NEWCOMER);

    const next = advance(finishRound(joined, [LOSER]), Match.ROUND_OVER_TICKS);

    assert.equal(joined.round.players.length, SLOTS.length);
    assert.deepEqual(next.round.players.map((player) => player.slot).sort(), [
      ...SLOTS,
      NEWCOMER,
    ]);
  });

  it("picks an arena at random when no arena was chosen", () => {
    const arenas = new Set<Arena.Id>();
    for (let seed = 0; seed < Arena.IDS.length * Arena.IDS.length; seed++) {
      arenas.add(Match.create(SLOTS, null, seed).round.layout.id);
    }

    assert.equal(arenas.size, Arena.IDS.length);
  });

  it("keeps a single player's practice round running until they fall", () => {
    const solo = advance(
      Match.create([WINNER], Arena.Id.Classic, SEED),
      Match.COUNTDOWN_TICKS + 1,
    );

    assert.equal(solo.phase, Match.Phase.Playing);
    assert.equal(Round.alive(finishRound(solo, [WINNER]).round).length, 0);
  });
});
