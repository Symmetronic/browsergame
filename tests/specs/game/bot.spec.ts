import * as Bot from "#/src/game/bot.ts";
import * as Simulation from "#/src/game/simulation.ts";
import { createSeededRandom } from "#/tests/utils/random.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const FRAMES_PER_SECOND = 60;

const FRAME = 1 / FRAMES_PER_SECOND;

const FRACTION = { half: 0.5, fifth: 0.2 } as const;

const CRAWLING_SPEED = 0.08;

const SPEED = 8;

const TOLERANCE = 0.1;

const MATCHES = 10;

const MIN_WINS_OF_STRONGER_BOT = 8;

const MAX_MATCH_SECONDS = 600;

const MAX_MATCH_FRAMES = MAX_MATCH_SECONDS * FRAMES_PER_SECOND;

const SETTLE_SECONDS = 2;

function playMatch(
  south: Bot.Difficulty,
  north: Bot.Difficulty,
  seed: number,
): Simulation.Side | null {
  const random = createSeededRandom(seed);
  const bots = {
    south: Bot.create(south, "south", random),
    north: Bot.create(north, "north", random),
  };
  let state = Simulation.createMatch();
  for (let frame = 0; frame < MAX_MATCH_FRAMES; frame++) {
    state = Simulation.withPaddle(
      state,
      "south",
      bots.south.move(state, FRAME),
    );
    state = Simulation.withPaddle(
      state,
      "north",
      bots.north.move(state, FRAME),
    );
    state = Simulation.step(state, FRAME, random).state;
    if (state.winner !== null) {
      return state.winner;
    }
  }
  return null;
}

function settle(
  state: Simulation.MatchState,
  difficulty: Bot.Difficulty,
  side: Simulation.Side,
): Simulation.MatchState {
  const bot = Bot.create(difficulty, side, () => FRACTION.half);
  let current = state;
  for (let time = 0; time < SETTLE_SECONDS; time += FRAME) {
    current = Simulation.withPaddle(current, side, bot.move(current, FRAME));
  }
  return current;
}

describe("bot", () => {
  it("moves its paddle to where the ball will land", () => {
    const landing = Simulation.FIELD.width * FRACTION.fifth;
    const game: Simulation.MatchState = {
      ...Simulation.createMatch(),
      phase: "playing",
      ball: {
        x: landing,
        y: Simulation.paddleY("north") + 1,
        vx: 0,
        vy: -CRAWLING_SPEED,
      },
    };

    const state = settle(game, "hard", "north");

    assert.ok(Math.abs(state.paddles.north - landing) < TOLERANCE);
  });

  it("returns to the middle while the ball moves away", () => {
    const game: Simulation.MatchState = {
      ...Simulation.withPaddle(Simulation.createMatch(), "south", 0),
      phase: "playing",
      ball: {
        x: 0,
        y: Simulation.FIELD.height * FRACTION.half,
        vx: 0,
        vy: -SPEED,
      },
    };

    const state = settle(game, "easy", "south");

    assert.equal(state.paddles.south, Simulation.centerX());
  });

  it("finishes a match against another bot", () => {
    assert.notEqual(playMatch("medium", "medium", 1), null);
  });

  for (const [stronger, weaker] of [
    ["hard", "medium"],
    ["medium", "easy"],
  ] as const) {
    it(`plays ${stronger} stronger than ${weaker}`, () => {
      let wins = 0;
      for (let seed = 0; seed < MATCHES; seed++) {
        const southIsStronger = seed < MATCHES * FRACTION.half;
        const winner = southIsStronger
          ? playMatch(stronger, weaker, seed)
          : playMatch(weaker, stronger, seed);
        if (winner === (southIsStronger ? "south" : "north")) {
          wins++;
        }
      }

      assert.ok(
        wins >= MIN_WINS_OF_STRONGER_BOT,
        `${stronger} won only ${String(wins)} of ${String(MATCHES)}`,
      );
    });
  }
});
