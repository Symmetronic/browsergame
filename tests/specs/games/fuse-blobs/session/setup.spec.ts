import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Bot from "#/src/games/fuse-blobs/game/bot.ts";
import * as Setup from "#/src/games/fuse-blobs/session/setup.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const ANA = 0;

const BEN = 5;

const STARTING_BLOBS = 4;

function filledWithBots(state: Setup.State): Setup.State {
  let current = state;
  while (!Setup.isFull(current)) {
    current = Setup.addBot(current, Bot.Difficulty.Easy);
  }
  return current;
}

function alone(): Setup.State {
  return Setup.create([{ slot: ANA, name: "Ana" }]);
}

describe("setup", () => {
  it("keeps the slots of the people who play and fills up to four blobs with bots", () => {
    const state = Setup.create([
      { slot: BEN, name: "Ben" },
      { slot: ANA, name: "Ana" },
    ]);

    assert.equal(state.participants.length, STARTING_BLOBS);
    assert.deepEqual(
      state.participants
        .filter((entry) => entry.kind === Setup.Kind.Human)
        .map((entry) => [entry.slot, entry.name]),
      [
        [ANA, "Ana"],
        [BEN, "Ben"],
      ],
    );
  });

  it("names bots so they can be told apart", () => {
    const state = filledWithBots(alone());

    const names = state.participants.map((entry) => entry.name);
    assert.equal(new Set(names).size, Arena.MAX_PLAYERS);
  });

  it("seats no more than eight blobs", () => {
    const full = filledWithBots(alone());

    assert.equal(Setup.addBot(full, Bot.Difficulty.Hard), full);
  });

  it("removes bots, but not people", () => {
    const state = alone();
    const bot = state.participants.find(
      (entry) => entry.kind === Setup.Kind.Bot,
    );
    assert.ok(bot);

    const withoutBot = Setup.removeBot(state, bot.slot);

    assert.equal(Setup.participant(withoutBot, bot.slot), null);
    assert.notEqual(Setup.participant(Setup.removeBot(state, ANA), ANA), null);
  });

  it("hands a person's seat to a bot and back out again", () => {
    const state = alone();

    const botted = Setup.replaceWithBot(state, ANA);
    const removed = Setup.remove(botted, ANA);

    assert.equal(Setup.participant(botted, ANA)?.kind, Setup.Kind.Bot);
    assert.equal(Setup.participant(removed, ANA), null);
  });

  it("changes the difficulty of bots only", () => {
    const state = alone();
    const bot = state.participants.find(
      (entry) => entry.kind === Setup.Kind.Bot,
    );
    assert.ok(bot);

    const changed = Setup.setDifficulty(
      Setup.setDifficulty(state, bot.slot, Bot.Difficulty.Hard),
      ANA,
      Bot.Difficulty.Hard,
    );

    assert.equal(
      Setup.participant(changed, bot.slot)?.difficulty,
      Bot.Difficulty.Hard,
    );
    assert.equal(
      Setup.participant(changed, ANA)?.difficulty,
      Bot.Difficulty.Normal,
    );
  });

  it("needs two blobs to start", () => {
    let state = alone();
    for (const entry of state.participants) {
      state = Setup.removeBot(state, entry.slot);
    }

    assert.ok(!Setup.canStart(state));
    assert.ok(Setup.canStart(Setup.addBot(state, Bot.Difficulty.Easy)));
  });

  it("cleans up names", () => {
    assert.equal(Setup.cleanName("   "), "Blob");
    assert.equal(Setup.cleanName("<script>"), "script");
    assert.equal(
      Setup.cleanName("A name that is far too long").length,
      Setup.NAME_LENGTH,
    );
  });

  it("remembers the chosen arena", () => {
    assert.equal(Setup.setArena(alone(), Arena.Id.Ice).arena, Arena.Id.Ice);
  });
});
