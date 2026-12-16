import { BIOMES, biomeFor } from "#/src/games/gears-and-goo/view/terrain.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 123_456_789;
const NEGATIVE = -7;

describe("biomeFor", () => {
  it("rolls every biome across match seeds", () => {
    const seen = new Set(
      Array.from({ length: BIOMES.length }, (_, seed) => biomeFor(seed).name),
    );
    assert.equal(seen.size, BIOMES.length);
  });

  it("gives every player the same biome for the same seed", () => {
    assert.equal(biomeFor(SEED), biomeFor(SEED));
    assert.ok(BIOMES.includes(biomeFor(NEGATIVE)));
  });
});
