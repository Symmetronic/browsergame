import * as Random from "#/src/game/random.ts";

export enum Id {
  Classic = "classic",
  Ice = "ice",
  Portals = "portals",
}

export const IDS: readonly Id[] = [Id.Classic, Id.Ice, Id.Portals];

export enum Tile {
  Floor = "floor",
  Wall = "wall",
  Crate = "crate",
  BombUp = "bomb-up",
  RangeUp = "range-up",
  SpeedUp = "speed-up",
}

export const TILES: readonly Tile[] = [
  Tile.Floor,
  Tile.Wall,
  Tile.Crate,
  Tile.BombUp,
  Tile.RangeUp,
  Tile.SpeedUp,
];

export const POWER_UPS: readonly Tile[] = [
  Tile.BombUp,
  Tile.RangeUp,
  Tile.SpeedUp,
];

export enum Direction {
  Up = "up",
  Right = "right",
  Down = "down",
  Left = "left",
}

export const DIRECTIONS: readonly Direction[] = [
  Direction.Up,
  Direction.Right,
  Direction.Down,
  Direction.Left,
];

export interface Offset {
  readonly dx: number;
  readonly dy: number;
}

export interface Layout {
  readonly id: Id;
  readonly cols: number;
  readonly rows: number;
  readonly tiles: readonly Tile[];
  readonly ice: readonly boolean[];
  readonly portals: ReadonlyMap<number, number>;
  readonly spawns: readonly number[];
  readonly closingOrder: readonly number[];
}

export const MAX_PLAYERS = 8;

const SMALL = { cols: 13, rows: 9 };

const LARGE = { cols: 17, rows: 11 };

const SMALL_ARENA_MAX_PLAYERS = 4;

const CRATE_DENSITY: Readonly<Record<Id, number>> = {
  [Id.Classic]: 0.72,
  [Id.Ice]: 0.6,
  [Id.Portals]: 0.66,
};

const ICE_RADIUS_X = 0.78;

const ICE_RADIUS_Y = 0.72;

const PORTAL_INSET = 3;

const HALF = 0.5;

const PILLAR_SPACING = 2;

export function offsetOf(direction: Direction): Offset {
  switch (direction) {
    case Direction.Up: {
      return { dx: 0, dy: -1 };
    }
    case Direction.Right: {
      return { dx: 1, dy: 0 };
    }
    case Direction.Down: {
      return { dx: 0, dy: 1 };
    }
    case Direction.Left: {
      return { dx: -1, dy: 0 };
    }
  }
}

export function isHorizontal(direction: Direction): boolean {
  return direction === Direction.Left || direction === Direction.Right;
}

export function opposite(direction: Direction): Direction {
  switch (direction) {
    case Direction.Up: {
      return Direction.Down;
    }
    case Direction.Right: {
      return Direction.Left;
    }
    case Direction.Down: {
      return Direction.Up;
    }
    case Direction.Left: {
      return Direction.Right;
    }
  }
}

export function cellOf(
  layout: Pick<Layout, "cols">,
  x: number,
  y: number,
): number {
  return y * layout.cols + x;
}

export function columnOf(layout: Pick<Layout, "cols">, cell: number): number {
  return cell % layout.cols;
}

export function rowOf(layout: Pick<Layout, "cols">, cell: number): number {
  return Math.floor(cell / layout.cols);
}

export function neighbor(
  layout: Pick<Layout, "cols" | "rows">,
  cell: number,
  direction: Direction,
): number | null {
  const { dx, dy } = offsetOf(direction);
  const x = columnOf(layout, cell) + dx;
  const y = rowOf(layout, cell) + dy;
  if (x < 0 || y < 0 || x >= layout.cols || y >= layout.rows) {
    return null;
  }
  return cellOf(layout, x, y);
}

export function isSolid(tile: Tile): boolean {
  return tile === Tile.Wall || tile === Tile.Crate;
}

export function isPowerUp(tile: Tile): boolean {
  return POWER_UPS.includes(tile);
}

export function sizeFor(players: number): { cols: number; rows: number } {
  return players > SMALL_ARENA_MAX_PLAYERS ? LARGE : SMALL;
}

export function create(id: Id, players: number, seed: Random.Seed): Layout {
  const { cols, rows } = sizeFor(players);
  const grid = { cols, rows };
  const spawns = spawnCells(grid).slice(0, Math.max(players, 1));
  const portals = id === Id.Portals ? portalPairs(grid) : new Map();
  const kept = new Set<number>(portals.keys());
  for (const spawn of spawns) {
    kept.add(spawn);
    for (const direction of DIRECTIONS) {
      const next = neighbor(grid, spawn, direction);
      if (next !== null) {
        kept.add(next);
      }
    }
  }

  const tiles: Tile[] = [];
  const ice: boolean[] = [];
  let state = seed;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = cellOf(grid, x, y);
      const draw = Random.next(state);
      state = draw.seed;
      tiles.push(baseTile(grid, x, y, kept.has(cell), draw.value, id));
      ice.push(id === Id.Ice && insideIceRink(grid, x, y));
    }
  }

  return {
    id,
    cols,
    rows,
    tiles,
    ice,
    portals,
    spawns,
    closingOrder: spiral(grid).filter((cell) => tiles[cell] !== Tile.Wall),
  };
}

function baseTile(
  grid: { cols: number; rows: number },
  x: number,
  y: number,
  kept: boolean,
  roll: number,
  id: Id,
): Tile {
  if (x === 0 || y === 0 || x === grid.cols - 1 || y === grid.rows - 1) {
    return Tile.Wall;
  }
  if (x % PILLAR_SPACING === 0 && y % PILLAR_SPACING === 0) {
    return Tile.Wall;
  }
  if (!kept && roll < CRATE_DENSITY[id]) {
    return Tile.Crate;
  }
  return Tile.Floor;
}

function insideIceRink(
  grid: { cols: number; rows: number },
  x: number,
  y: number,
): boolean {
  const centerX = (grid.cols - 1) * HALF;
  const centerY = (grid.rows - 1) * HALF;
  const radiusX = (grid.cols - PILLAR_SPACING) * HALF * ICE_RADIUS_X;
  const radiusY = (grid.rows - PILLAR_SPACING) * HALF * ICE_RADIUS_Y;
  return Math.hypot((x - centerX) / radiusX, (y - centerY) / radiusY) <= 1;
}

function spawnCells(grid: { cols: number; rows: number }): number[] {
  const right = grid.cols - PILLAR_SPACING;
  const bottom = grid.rows - PILLAR_SPACING;
  const middleX = (grid.cols - 1) / PILLAR_SPACING;
  const middleY = (grid.rows - 1) / PILLAR_SPACING;
  return [
    cellOf(grid, 1, 1),
    cellOf(grid, right, bottom),
    cellOf(grid, right, 1),
    cellOf(grid, 1, bottom),
    cellOf(grid, middleX, 1),
    cellOf(grid, middleX, bottom),
    cellOf(grid, 1, middleY),
    cellOf(grid, right, middleY),
  ];
}

function portalPairs(grid: {
  cols: number;
  rows: number;
}): Map<number, number> {
  const near = PORTAL_INSET;
  const farX = grid.cols - 1 - PORTAL_INSET;
  const farY = grid.rows - 1 - PORTAL_INSET;
  const pairs: [number, number][] = [
    [cellOf(grid, near, near), cellOf(grid, farX, farY)],
    [cellOf(grid, farX, near), cellOf(grid, near, farY)],
  ];
  const portals = new Map<number, number>();
  for (const [a, b] of pairs) {
    portals.set(a, b);
    portals.set(b, a);
  }
  return portals;
}

function spiral(grid: { cols: number; rows: number }): number[] {
  const order: number[] = [];
  let left = 1;
  let top = 1;
  let right = grid.cols - PILLAR_SPACING;
  let bottom = grid.rows - PILLAR_SPACING;
  while (left <= right && top <= bottom) {
    for (let x = left; x <= right; x++) {
      order.push(cellOf(grid, x, top));
    }
    for (let y = top + 1; y <= bottom; y++) {
      order.push(cellOf(grid, right, y));
    }
    if (top < bottom) {
      for (let x = right - 1; x >= left; x--) {
        order.push(cellOf(grid, x, bottom));
      }
    }
    if (left < right) {
      for (let y = bottom - 1; y > top; y--) {
        order.push(cellOf(grid, left, y));
      }
    }
    left++;
    top++;
    right--;
    bottom--;
  }
  return order;
}
