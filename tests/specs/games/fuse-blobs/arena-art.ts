import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";

const SYMBOLS: Readonly<Record<string, Arena.Tile>> = {
  "#": Arena.Tile.Wall,
  c: Arena.Tile.Crate,
  b: Arena.Tile.BombUp,
  r: Arena.Tile.RangeUp,
  s: Arena.Tile.SpeedUp,
};

const ICE = "~";

const SPAWN = /\d/u;

const PORTAL = /[A-Z]/u;

const MARK = /[w-z]/u;

const CENTER = 0.5;

export interface Art {
  readonly layout: Arena.Layout;
  readonly mark: (name: string) => number;
  readonly center: (name: string) => { x: number; y: number };
}

export function arenaFromArt(art: readonly string[]): Art {
  const rows = art.length;
  const cols = art[0]?.length ?? 0;
  const tiles: Arena.Tile[] = [];
  const ice: boolean[] = [];
  const spawns: number[] = [];
  const marks = new Map<string, number>();
  const portalCells = new Map<string, number[]>();
  art.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) {
      const symbol = line.charAt(x);
      const cell = y * cols + x;
      tiles.push(SYMBOLS[symbol] ?? Arena.Tile.Floor);
      ice.push(symbol === ICE);
      if (SPAWN.test(symbol)) {
        spawns[Number(symbol)] = cell;
      }
      if (MARK.test(symbol)) {
        marks.set(symbol, cell);
      }
      if (PORTAL.test(symbol)) {
        portalCells.set(symbol, [...(portalCells.get(symbol) ?? []), cell]);
      }
    }
  });
  const portals = new Map<number, number>();
  for (const [a, b] of portalCells.values()) {
    if (a !== undefined && b !== undefined) {
      portals.set(a, b);
      portals.set(b, a);
    }
  }
  const layout: Arena.Layout = {
    id: Arena.Id.Classic,
    cols,
    rows,
    tiles,
    ice,
    portals,
    spawns,
    closingOrder: tiles.flatMap((tile, cell) =>
      tile === Arena.Tile.Wall ? [] : [cell],
    ),
  };
  function mark(name: string): number {
    const cell = marks.get(name);
    if (cell === undefined) {
      throw new Error(`No mark "${name}" in the arena art`);
    }
    return cell;
  }
  return {
    layout,
    mark,
    center(name) {
      const cell = mark(name);
      return {
        x: Arena.columnOf(layout, cell) + CENTER,
        y: Arena.rowOf(layout, cell) + CENTER,
      };
    },
  };
}
