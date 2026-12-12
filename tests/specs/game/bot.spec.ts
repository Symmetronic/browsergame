import { createBot, type Difficulty } from "#/src/game/bot.ts";
import {
  centerX,
  createMatch,
  FIELD,
  paddleY,
  step,
  withPaddle,
  type MatchState,
  type Side,
} from "#/src/game/simulation.ts";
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
  south: Difficulty,
  north: Difficulty,
  seed: number,
): Side | null {
  const random = createSeededRandom(seed);
  const bots = {
    south: createBot(south, "south", random),
    north: createBot(north, "north", random),
  };
  let state = createMatch();
  for (let frame = 0; frame < MAX_MATCH_FRAMES; frame++) {
    state = withPaddle(state, "south", bots.south.move(state, FRAME));
    state = withPaddle(state, "north", bots.north.move(state, FRAME));
    state = step(state, FRAME, random).state;
    if (state.winner !== null) {
      return state.winner;
    }
  }
  return null;
}

function settle(
  state: MatchState,
  difficulty: Difficulty,
  side: Side,
): MatchState {
  const bot = createBot(difficulty, side, () => FRACTION.half);
  let current = state;
  for (let time = 0; time < SETTLE_SECONDS; time += FRAME) {
    current = withPaddle(current, side, bot.move(current, FRAME));
  }
  return current;
}

describe("bot", () => {
  it("moves its paddle to where the ball will land", () => {
    const landing = FIELD.width * FRACTION.fifth;
    const game: MatchState = {
      ...createMatch(),
      phase: "playing",
      ball: { x: landing, y: paddleY("north") + 1, vx: 0, vy: -CRAWLING_SPEED },
    };

    const state = settle(game, "hard", "north");

    assert.ok(Math.abs(state.paddles.north - landing) < TOLERANCE);
  });

  it("returns to the middle while the ball moves away", () => {
    const game: MatchState = {
      ...withPaddle(createMatch(), "south", 0),
      phase: "playing",
      ball: { x: 0, y: FIELD.height * FRACTION.half, vx: 0, vy: -SPEED },
    };

    const state = settle(game, "easy", "south");

    assert.equal(state.paddles.south, centerX());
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
