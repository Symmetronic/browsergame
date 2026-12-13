import * as Arena from "#/src/game/arena.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const SEED = 7;

const OTHER_SEED = 8;

const FEW = 4;

const MANY = 5;

function border(layout: Arena.Layout): number[] {
  return layout.tiles.flatMap((_, cell) => {
    const x = Arena.columnOf(layout, cell);
    const y = Arena.rowOf(layout, cell);
    const edge =
      x === 0 || y === 0 || x === layout.cols - 1 || y === layout.rows - 1;
    return edge ? [cell] : [];
  });
}

describe("arena", () => {
  it("grows from a small arena to a large one for more than four players", () => {
    const small = Arena.create(Arena.Id.Classic, FEW, SEED);
    const large = Arena.create(Arena.Id.Classic, MANY, SEED);

    assert.ok(small.cols < large.cols && small.rows < large.rows);
    assert.deepEqual(Arena.sizeFor(FEW), {
      cols: small.cols,
      rows: small.rows,
    });
  });

  it("encloses the arena with walls", () => {
    for (const id of Arena.IDS) {
      const layout = Arena.create(id, MANY, SEED);

      assert.ok(
        border(layout).every((cell) => layout.tiles[cell] === Arena.Tile.Wall),
      );
    }
  });

  it("gives every player a spawn cell with room to move", () => {
    for (let players = 1; players <= Arena.MAX_PLAYERS; players++) {
      const layout = Arena.create(Arena.Id.Classic, players, SEED);

      assert.equal(new Set(layout.spawns).size, players);
      for (const spawn of layout.spawns) {
        assert.equal(layout.tiles[spawn], Arena.Tile.Floor);
        const free = Arena.DIRECTIONS.map((direction) =>
          Arena.neighbor(layout, spawn, direction),
        ).filter(
          (cell) => cell !== null && layout.tiles[cell] === Arena.Tile.Floor,
        );
        assert.ok(free.length >= 1);
      }
    }
  });

  it("scatters crates differently for each seed but repeatably for the same seed", () => {
    const first = Arena.create(Arena.Id.Classic, FEW, SEED);

    assert.deepEqual(
      Arena.create(Arena.Id.Classic, FEW, SEED).tiles,
      first.tiles,
    );
    assert.notDeepEqual(
      Arena.create(Arena.Id.Classic, FEW, OTHER_SEED).tiles,
      first.tiles,
    );
    assert.ok(first.tiles.includes(Arena.Tile.Crate));
  });

  it("freezes ice only in the ice arena", () => {
    assert.ok(Arena.create(Arena.Id.Ice, FEW, SEED).ice.some(Boolean));
    assert.ok(!Arena.create(Arena.Id.Classic, FEW, SEED).ice.some(Boolean));
  });

  it("links portals in pairs on free cells only in the portal arena", () => {
    const layout = Arena.create(Arena.Id.Portals, MANY, SEED);

    assert.ok(layout.portals.size > 0);
    for (const [from, to] of layout.portals) {
      assert.equal(layout.portals.get(to), from);
      assert.equal(layout.tiles[from], Arena.Tile.Floor);
    }
    assert.equal(Arena.create(Arena.Id.Classic, MANY, SEED).portals.size, 0);
  });

  it("closes every free cell once, from the edge inwards", () => {
    const layout = Arena.create(Arena.Id.Classic, FEW, SEED);
    const free = layout.tiles.flatMap((tile, cell) =>
      tile === Arena.Tile.Wall ? [] : [cell],
    );

    assert.deepEqual(
      [...layout.closingOrder].sort((a, b) => a - b),
      free,
    );
    assert.equal(layout.closingOrder[0], Arena.cellOf(layout, 1, 1));
  });

  it("finds neighbors and stays inside the arena", () => {
    const layout = Arena.create(Arena.Id.Classic, FEW, SEED);
    const corner = Arena.cellOf(layout, 0, 0);

    assert.equal(Arena.neighbor(layout, corner, Arena.Direction.Up), null);
    assert.equal(
      Arena.neighbor(layout, corner, Arena.Direction.Right),
      Arena.cellOf(layout, 1, 0),
    );
    assert.equal(Arena.opposite(Arena.Direction.Left), Arena.Direction.Right);
  });
});
