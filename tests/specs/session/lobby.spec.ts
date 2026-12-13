import * as Arena from "#/src/game/arena.ts";
import * as Bot from "#/src/game/bot.ts";
import * as Lobby from "#/src/session/lobby.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const WANTED_COLOR = 3;

function joined(
  state: Lobby.State,
  name: string,
  color: number,
): { state: Lobby.State; slot: number } {
  const result = Lobby.addHuman(state, name, color);
  assert.ok(result);
  return result;
}

function filledWithBots(state: Lobby.State): Lobby.State {
  let current = state;
  while (!Lobby.isFull(current)) {
    current = Lobby.addBot(current, Bot.Difficulty.Easy);
  }
  return current;
}

describe("lobby", () => {
  it("gives each participant their own slot and colour", () => {
    const first = joined(Lobby.create(), "Ana", WANTED_COLOR);
    const second = joined(first.state, "Ben", WANTED_COLOR);

    const [ana, ben] = second.state.participants;
    assert.equal(ana?.color, WANTED_COLOR);
    assert.notEqual(ben?.color, WANTED_COLOR);
    assert.notEqual(first.slot, second.slot);
  });

  it("names bots so they can be told apart", () => {
    const state = filledWithBots(Lobby.create());

    const names = state.participants.map((entry) => entry.name);
    assert.equal(new Set(names).size, Arena.MAX_PLAYERS);
  });

  it("seats no more than eight participants", () => {
    const full = filledWithBots(Lobby.create());

    assert.equal(Lobby.addHuman(full, "Late", 0), null);
    assert.equal(Lobby.addBot(full, Bot.Difficulty.Hard), full);
  });

  it("lets a person take over a bot's seat", () => {
    const full = filledWithBots(Lobby.create());

    const taken = Lobby.takeOverBot(full, "Late", WANTED_COLOR);

    assert.ok(taken);
    assert.equal(Lobby.participant(taken.state, taken.slot)?.name, "Late");
    assert.equal(
      Lobby.participant(taken.state, taken.slot)?.kind,
      Lobby.Kind.Human,
    );
  });

  it("hands a person's seat to a bot and back out again", () => {
    const { state, slot } = joined(Lobby.create(), "Ana", 0);

    const botted = Lobby.replaceWithBot(state, slot);
    const removed = Lobby.remove(botted, slot);

    assert.equal(Lobby.participant(botted, slot)?.kind, Lobby.Kind.Bot);
    assert.equal(Lobby.participant(removed, slot), null);
  });

  it("changes the difficulty of bots only", () => {
    const { state, slot } = joined(Lobby.create(), "Ana", 0);
    const withBot = Lobby.addBot(state, Bot.Difficulty.Easy);
    const bot = withBot.participants.find(
      (entry) => entry.kind === Lobby.Kind.Bot,
    );
    assert.ok(bot);

    const changed = Lobby.setDifficulty(
      Lobby.setDifficulty(withBot, bot.slot, Bot.Difficulty.Hard),
      slot,
      Bot.Difficulty.Hard,
    );

    assert.equal(
      Lobby.participant(changed, bot.slot)?.difficulty,
      Bot.Difficulty.Hard,
    );
    assert.equal(
      Lobby.participant(changed, slot)?.difficulty,
      Bot.Difficulty.Normal,
    );
  });

  it("needs two participants to start", () => {
    const alone = joined(Lobby.create(), "Ana", 0).state;

    assert.ok(!Lobby.canStart(alone));
    assert.ok(Lobby.canStart(Lobby.addBot(alone, Bot.Difficulty.Easy)));
  });

  it("cleans up names", () => {
    assert.equal(Lobby.cleanName("   "), "Blob");
    assert.equal(Lobby.cleanName("<script>"), "script");
    assert.equal(
      Lobby.cleanName("A name that is far too long").length,
      Lobby.NAME_LENGTH,
    );
  });

  it("remembers the chosen arena", () => {
    assert.equal(
      Lobby.setArena(Lobby.create(), Arena.Id.Ice).arena,
      Arena.Id.Ice,
    );
  });
});
