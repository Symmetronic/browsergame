import {
  Card,
  ECONOMY,
  RESEARCH,
  Role,
  Style,
  beats,
  counter,
  counteredBy,
  income,
  researchCost,
  researchable,
  specializeCost,
  towerCost,
} from "#/src/games/gears-and-goo/game/rules.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const ROLES = [Role.Runner, Role.Shooter, Role.Tank] as const;

describe("gears-and-goo rules", () => {
  it("closes the rock-paper-scissors cycle", () => {
    assert.equal(beats(Role.Runner), Role.Shooter);
    assert.equal(beats(Role.Shooter), Role.Tank);
    assert.equal(beats(Role.Tank), Role.Runner);
    for (const role of ROLES) {
      assert.equal(beats(counteredBy(role)), role);
      assert.ok(counter(role, beats(role)) > 1);
      assert.ok(counter(beats(role), role) < 1);
      assert.equal(counter(role, role), 1);
    }
  });

  it("makes Goo research cheaper and Gears research stronger per tier", () => {
    for (const [tier, gears] of RESEARCH[Style.Gears].entries()) {
      assert.ok(gears.cost > (RESEARCH[Style.Goo][tier]?.cost ?? 0));
    }
  });

  it("makes Goo cheaper to set up on captured bases but not on HQs", () => {
    assert.ok(
      specializeCost(Style.Goo, false) < specializeCost(Style.Gears, false),
    );
    assert.equal(specializeCost(Style.Goo, true), ECONOMY.specialize);
    assert.equal(specializeCost(Style.Gears, true), ECONOMY.specialize);
  });

  it("charges more for the second research tree", () => {
    const none = new Set<Card>();
    const goo = new Set([Card.SplitSpawn]);
    assert.ok(
      researchCost(goo, Card.PlatedHulls) >
        researchCost(none, Card.PlatedHulls),
    );
    assert.equal(
      researchCost(goo, Card.CreepTrails),
      researchCost(none, Card.CreepTrails),
    );
  });

  it("unlocks tiers in order and only with enough styled bases", () => {
    const none = new Set<Card>();
    assert.equal(researchable(none, Card.PlatedHulls, 0), false);
    assert.equal(researchable(none, Card.PlatedHulls, 1), true);
    assert.equal(researchable(none, Card.TurretGrid, ECONOMY.maxLevel), false);
    const first = new Set([Card.PlatedHulls]);
    assert.equal(researchable(first, Card.ServoLegs, 1), false);
    assert.equal(researchable(first, Card.TurretGrid, 1 + 1), true);
  });

  it("discounts Gears towers with Turret Grid", () => {
    const grid = new Set([Card.TurretGrid]);
    assert.ok(towerCost(grid, Style.Gears) < towerCost(grid, Style.Goo));
    assert.equal(towerCost(new Set(), Style.Gears), ECONOMY.tower);
  });

  it("pays more than linear income for more bases", () => {
    const single = income([1]);
    const many = income([1, 1, 1, 1]);
    assert.ok(many > single * (1 + 1 + 1 + 1));
  });
});
