import { Site, build, nextHop } from "#/src/games/gears-and-goo/game/map.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEATS = { fewest: 2, most: 8 } as const;
const PER_SEAT = 3;

describe("gears-and-goo map", () => {
  it("places 3 bases per seat plus the core", () => {
    const counts = Array.from(
      { length: SEATS.most - 1 },
      (_, index) => index + SEATS.fewest,
    );
    for (const seats of counts) {
      const layout = build(seats);
      assert.equal(layout.bases.length, PER_SEAT * seats + 1);
      assert.equal(
        layout.bases.filter((base) => base.site === Site.Hq).length,
        seats,
      );
      assert.equal(
        layout.bases.filter((base) => base.site === Site.Core).length,
        1,
      );
    }
  });

  it("keeps every base inside the map", () => {
    const layout = build(SEATS.most);
    for (const base of layout.bases) {
      assert.ok(
        base.x > 0 &&
          base.y > 0 &&
          base.x < layout.size &&
          base.y < layout.size,
      );
    }
  });

  it("connects every base to the rest of the map", () => {
    const layout = build(SEATS.fewest + SEATS.fewest);
    for (const base of layout.bases) {
      assert.ok((layout.neighbors[base.id]?.length ?? 0) >= SEATS.fewest);
    }
  });

  it("finds the first lane toward the nearest goal", () => {
    const layout = build(SEATS.fewest + SEATS.fewest);
    const hq = layout.bases.find(
      (base) => base.site === Site.Hq && base.seat === 0,
    );
    const core = layout.bases.find((base) => base.site === Site.Core);
    assert.ok(hq !== undefined && core !== undefined);
    const step = nextHop(layout, hq.id, (id) => id === core.id);
    assert.ok(step !== null);
    assert.equal(layout.bases[step]?.site, Site.Inner);
    assert.equal(
      nextHop(layout, hq.id, () => false),
      null,
    );
  });
});
