import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import { arenaFromArt } from "#/tests/specs/games/fuse-blobs/arena-art.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 11;

const MATCHES = 6;

const DUEL_TICK_LIMIT = Round.SUDDEN_DEATH_TICK + Round.SUDDEN_DEATH_TICK;

const BOMB_RANGE = 2;

const PLENTY_OF_FUSES = 6;

const DUELISTS = [0, 1];

function playRound(
  state: Round.State,
  brains: Map<number, Bot.Brain>,
  ticks: number,
): Round.State {
  let current = state;
  for (let tick = 0; tick < ticks && Round.alive(current).length > 0; tick++) {
    const inputs = new Map<number, Round.Input>();
    for (const [slot, brain] of brains) {
      const decision = Bot.think(brain, current, slot);
      brains.set(slot, decision.brain);
      inputs.set(slot, decision.input);
    }
    current = Round.step(current, inputs);
  }
  return current;
}

function duel(
  first: Bot.Difficulty,
  second: Bot.Difficulty,
  seed: number,
): Match.State {
  let state = Match.create(DUELISTS, Arena.Id.Classic, seed);
  const brains = new Map([
    [0, Bot.create(first, seed)],
    [1, Bot.create(second, -seed)],
  ]);
  for (
    let tick = 0;
    tick < DUEL_TICK_LIMIT && state.phase !== Match.Phase.RoundOver;
    tick++
  ) {
    const inputs = new Map<number, Round.Input>();
    for (const [slot, brain] of brains) {
      const decision = Bot.think(brain, state.round, slot);
      brains.set(slot, decision.brain);
      inputs.set(slot, decision.input);
    }
    state = Match.step(state, inputs);
  }
  return state;
}

describe("bot", () => {
  it("runs from a bomb about to explode", () => {
    for (const difficulty of Bot.DIFFICULTIES) {
      const art = arenaFromArt(["#######", "#.x...#", "#.###.#", "#######"]);
      const layout = { ...art.layout, spawns: [art.mark("x")] };
      const state = {
        ...Round.create(layout, [0], SEED),
        bombs: [
          {
            cell: art.mark("x"),
            slot: 1,
            range: BOMB_RANGE,
            fuse: Round.FUSE_TICKS,
          },
        ],
      };

      const after = playRound(
        state,
        new Map([[0, Bot.create(difficulty, SEED)]]),
        Round.FUSE_TICKS + 1,
      );

      assert.ok(after.players[0]?.alive, difficulty);
    }
  });

  it("blows up crates and survives its own bombs", () => {
    const { layout } = arenaFromArt([
      "#######",
      "#0....#",
      "#.#.#.#",
      "#c...c#",
      "#######",
    ]);
    const brains = new Map([[0, Bot.create(Bot.Difficulty.Normal, SEED)]]);

    const after = playRound(
      Round.create(layout, [0], SEED),
      brains,
      Round.FUSE_TICKS * PLENTY_OF_FUSES,
    );

    assert.ok(!after.tiles.includes(Arena.Tile.Crate));
    assert.ok(after.players[0]?.alive);
  });

  it("stays idle once eliminated", () => {
    const { layout } = arenaFromArt(["#####", "#0..#", "#####"]);
    const state = Round.create(layout, [0], SEED);
    const fallen = {
      ...state,
      players: state.players.map((player) => ({ ...player, alive: false })),
    };

    assert.deepEqual(
      Bot.think(Bot.create(Bot.Difficulty.Hard, SEED), fallen, 0).input,
      Round.IDLE,
    );
  });

  it("decides every round between bots", () => {
    for (let match = 0; match < MATCHES; match++) {
      assert.equal(
        duel(Bot.Difficulty.Normal, Bot.Difficulty.Normal, match).phase,
        Match.Phase.RoundOver,
      );
    }
  });

  it("wins more often on hard than on easy", () => {
    let hardWins = 0;
    let easyWins = 0;
    for (let match = 0; match < MATCHES; match++) {
      const winner = duel(
        Bot.Difficulty.Hard,
        Bot.Difficulty.Easy,
        match,
      ).roundWinner;
      hardWins += winner === 0 ? 1 : 0;
      easyWins += winner === 1 ? 1 : 0;
    }

    assert.ok(
      hardWins > easyWins,
      `hard ${String(hardWins)} : easy ${String(easyWins)}`,
    );
  });
});
