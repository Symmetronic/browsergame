import {
  BARE,
  Cosmetic,
  credit,
  EMPTY_WARDROBE,
  isCosmetic,
  merge,
  purchase,
  readWardrobe,
  Slot,
  toggle,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import { Judgement } from "#/src/games/cat-pier/game/events.ts";
import {
  aimPoint,
  angleTo,
  homeLook,
  inLake,
} from "#/src/games/cat-pier/game/lake.ts";
import { Grade, Rhythm } from "#/src/games/cat-pier/game/rhythm.ts";
import {
  buy,
  canBuy,
  isItem,
  Item,
  offer,
} from "#/src/games/cat-pier/game/shop.ts";
import { Team } from "#/src/games/cat-pier/game/tuning.ts";
import {
  autoSeats,
  lineup,
  Role,
  rolesOf,
  toggleRole,
  withoutSlot,
} from "#/src/games/cat-pier/session/roles.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const WINDOW_MS = 200;
const NOTE_AT = 1000;
const CLOSE_MS = 30;
const LATE_MS = 150;
const RICH = 100;
const ANGLE_EPSILON = 1e-3;
const THREE_PLAYERS = 3;
const SIX_PLAYERS = 6;
const SLOTS_THREE = Array.from({ length: THREE_PLAYERS }, (_, i) => i);
const SLOTS_SIX = Array.from({ length: SIX_PLAYERS }, (_, i) => i);

describe("cat pier roles", () => {
  it("alternates teams and gives each member a role", () => {
    const seats = autoSeats(SLOTS_SIX);
    const red = seats.filter((s) => s.team === Team.Red);
    const blue = seats.filter((s) => s.team === Team.Blue);
    assert.equal(red.length, blue.length);
    assert.deepEqual(
      red.map((s) => s.roles[0]),
      [Role.Eyes, Role.PawOne, Role.PawTwo],
    );
  });

  it("lets the first cat of a small team cover the free roles", () => {
    const seats = autoSeats(SLOTS_THREE);
    const roles = lineup(seats);
    const [captain] = seats.filter((s) => s.team === Team.Red);
    assert.ok(captain !== undefined);
    assert.equal(roles[Team.Red][Role.PawTwo], captain.slot);
    assert.deepEqual(rolesOf(roles, captain.slot).roles, [
      Role.Eyes,
      Role.PawTwo,
    ]);
  });

  it("moves a role to whoever claims it and covers a cat that leaves", () => {
    const seats = autoSeats(SLOTS_SIX);
    const [eyes, paw] = seats.filter((s) => s.team === Team.Blue);
    assert.ok(eyes !== undefined && paw !== undefined);
    const moved = toggleRole(seats, paw.slot, Team.Blue, Role.Eyes);
    assert.equal(lineup(moved)[Team.Blue][Role.Eyes], paw.slot);
    const left = withoutSlot(seats, eyes.slot);
    assert.equal(lineup(left)[Team.Blue][Role.Eyes], paw.slot);
  });
});

describe("cat pier shop and wardrobe", () => {
  it("spends team yarn and keeps one-off items unique", () => {
    const purse = buy({ yarn: RICH, owned: [] }, Item.Lure);
    assert.equal(purse.yarn, RICH - offer(Item.Lure).price);
    assert.equal(canBuy(purse, Item.Lure), false);
    assert.equal(canBuy(purse, Item.Snowball), true);
    assert.equal(canBuy({ yarn: 0, owned: [] }, Item.SantaHat), false);
    assert.equal(isItem("lure"), true);
    assert.equal(isItem("whale"), false);
  });

  it("buys, wears and merges cosmetics", () => {
    const rich = credit(EMPTY_WARDROBE, RICH);
    const dressed = purchase(rich, Cosmetic.Crown);
    assert.equal(dressed.outfit[Slot.Hat], Cosmetic.Crown);
    assert.equal(purchase(EMPTY_WARDROBE, Cosmetic.Crown), EMPTY_WARDROBE);
    const bare = toggle(dressed, Cosmetic.Crown);
    assert.equal(bare.outfit[Slot.Hat], null);
    const merged = merge([BARE, dressed.outfit]);
    assert.equal(merged[Slot.Hat], Cosmetic.Crown);
    assert.equal(isCosmetic("crown"), true);
  });

  it("ignores broken saved wardrobes", () => {
    assert.deepEqual(readWardrobe("nope"), EMPTY_WARDROBE);
    const read = readWardrobe({
      wallet: -RICH,
      owned: ["crown", "whale"],
      outfit: { hat: "scarf", neck: null, fur: "crown" },
    });
    assert.equal(read.wallet, 0);
    assert.deepEqual(read.owned, [Cosmetic.Crown]);
    assert.deepEqual(read.outfit, BARE);
  });
});

describe("cat pier lake", () => {
  it("aims from each pier at open water", () => {
    for (const team of [Team.Red, Team.Blue]) {
      const look = homeLook(team);
      const aim = aimPoint(team, look);
      assert.ok(aim !== null);
      assert.ok(inLake(aim));
      assert.ok(angleTo(team, look, aim) < ANGLE_EPSILON);
      assert.equal(aimPoint(team, { yaw: look.yaw, pitch: 1 }), null);
    }
  });
});

describe("cat pier rhythm", () => {
  it("judges taps on the shared clock", () => {
    const rhythm = new Rhythm(WINDOW_MS);
    rhythm.load(
      [
        { id: 1, lane: 0, at: NOTE_AT },
        { id: 2, lane: 1, at: NOTE_AT },
      ],
      [0],
    );
    assert.equal(rhythm.active(1), false);
    const stray = rhythm.tap(0, 0);
    assert.equal(stray.grade, Grade.Stray);
    const hit = rhythm.tap(0, NOTE_AT + CLOSE_MS);
    assert.equal(hit.grade, Grade.Perfect);
    assert.equal(hit.judgement, Judgement.Hit);
    assert.deepEqual(rhythm.expire(NOTE_AT + WINDOW_MS + LATE_MS), []);
  });

  it("reports notes nobody tapped as misses", () => {
    const rhythm = new Rhythm(WINDOW_MS);
    rhythm.load([{ id: 1, lane: 1, at: NOTE_AT }], [0, 1]);
    const missed = rhythm.expire(NOTE_AT + WINDOW_MS + LATE_MS);
    assert.deepEqual(
      missed.map((m) => m.judgement),
      [Judgement.Miss],
    );
    assert.equal(rhythm.active(1), false);
  });
});
