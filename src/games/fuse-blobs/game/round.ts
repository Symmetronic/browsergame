import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Random from "#/src/games/fuse-blobs/game/random.ts";

export const TICK_RATE = 30;

export const FUSE_TICKS = 72;

export const BLAST_TICKS = 15;

const SUDDEN_DEATH_SECONDS = 120;

export const SUDDEN_DEATH_TICK = SUDDEN_DEATH_SECONDS * TICK_RATE;

export const CLOSING_INTERVAL_TICKS = 8;

const MAX_CAPACITY = 8;

const MAX_RANGE = 8;

const MAX_SPEED = 5;

const START_CAPACITY = 1;

const START_RANGE = 2;

const BASE_SPEED = 3.4;

const SPEED_STEP = 0.55;

const POWER_UP_CHANCE = 0.38;

const ALIGNED = 1e-6;

const MAX_LEGS = 4;

const HALF = 0.5;

export interface Input {
  readonly direction: Arena.Direction | null;
  readonly bomb: boolean;
}

export const IDLE: Input = { direction: null, bomb: false };

export interface Player {
  readonly slot: number;
  readonly x: number;
  readonly y: number;
  readonly alive: boolean;
  readonly facing: Arena.Direction;
  readonly moving: Arena.Direction | null;
  readonly capacity: number;
  readonly range: number;
  readonly speed: number;
}

export interface Bomb {
  readonly cell: number;
  readonly slot: number;
  readonly range: number;
  readonly fuse: number;
}

interface Reveal {
  readonly cell: number;
  readonly tile: Arena.Tile;
}

export interface Blast {
  readonly cell: number;
  readonly slot: number;
  readonly arms: readonly number[];
  readonly ttl: number;
  readonly reveals: readonly Reveal[];
}

export interface State {
  readonly layout: Arena.Layout;
  readonly tiles: readonly Arena.Tile[];
  readonly players: readonly Player[];
  readonly bombs: readonly Bomb[];
  readonly blasts: readonly Blast[];
  readonly tick: number;
  readonly closed: number;
  readonly seed: Random.Seed;
}

export function create(
  layout: Arena.Layout,
  slots: readonly number[],
  seed: Random.Seed,
): State {
  return {
    layout,
    tiles: layout.tiles,
    players: slots.map((slot, index) => {
      const spawn = layout.spawns[index % layout.spawns.length] ?? 0;
      return {
        slot,
        x: Arena.columnOf(layout, spawn) + HALF,
        y: Arena.rowOf(layout, spawn) + HALF,
        alive: true,
        facing: Arena.Direction.Down,
        moving: null,
        capacity: START_CAPACITY,
        range: START_RANGE,
        speed: 0,
      };
    }),
    bombs: [],
    blasts: [],
    tick: 0,
    closed: 0,
    seed,
  };
}

export function cellUnder(
  layout: Pick<Arena.Layout, "cols">,
  player: Pick<Player, "x" | "y">,
): number {
  return Arena.cellOf(layout, Math.floor(player.x), Math.floor(player.y));
}

export function speedOf(player: Pick<Player, "speed">): number {
  return (BASE_SPEED + player.speed * SPEED_STEP) / TICK_RATE;
}

export function alive(state: State): readonly Player[] {
  return state.players.filter((player) => player.alive);
}

export function blastCells(
  layout: Pick<Arena.Layout, "cols" | "rows">,
  blast: Pick<Blast, "cell" | "arms">,
): number[] {
  const cells = [blast.cell];
  Arena.DIRECTIONS.forEach((direction, index) => {
    let cell = blast.cell;
    for (let step = 0; step < (blast.arms[index] ?? 0); step++) {
      const next = Arena.neighbor(layout, cell, direction);
      if (next === null) {
        return;
      }
      cell = next;
      cells.push(cell);
    }
  });
  return cells;
}

export function burningCells(state: State): Set<number> {
  const burning = new Set<number>();
  for (const blast of state.blasts) {
    for (const cell of blastCells(state.layout, blast)) {
      burning.add(cell);
    }
  }
  return burning;
}

export function suddenDeathStarted(state: State): boolean {
  return state.tick >= SUDDEN_DEATH_TICK;
}

export function nextClosingCell(state: State): number | null {
  return state.layout.closingOrder[state.closed] ?? null;
}

export function ticksUntilClosing(state: State): number {
  if (state.tick < SUDDEN_DEATH_TICK) {
    return SUDDEN_DEATH_TICK - state.tick;
  }
  const since = state.tick - SUDDEN_DEATH_TICK;
  return CLOSING_INTERVAL_TICKS - (since % CLOSING_INTERVAL_TICKS);
}

export function predict(
  state: State,
  slot: number,
  inputs: readonly Input[],
): Player | null {
  let player = state.players.find((candidate) => candidate.slot === slot);
  if (player === undefined) {
    return null;
  }
  for (const input of inputs) {
    if (!player.alive) {
      return player;
    }
    player = move(state, player, input.direction);
  }
  return player;
}

export function step(state: State, inputs: ReadonlyMap<number, Input>): State {
  const world = new World(state);
  world.updatePlayers(inputs);
  world.updateBombs();
  world.updateBlasts();
  world.closeArena();
  world.burnPlayers();
  return world.toState();
}

class World {
  private readonly layout: Arena.Layout;
  private readonly tiles: Arena.Tile[];
  private players: Player[];
  private bombs: Bomb[];
  private blasts: Blast[];
  private readonly tick: number;
  private closed: number;
  private seed: Random.Seed;

  public constructor(state: State) {
    this.layout = state.layout;
    this.tiles = [...state.tiles];
    this.players = [...state.players];
    this.bombs = [...state.bombs];
    this.blasts = [...state.blasts];
    this.tick = state.tick + 1;
    this.closed = state.closed;
    this.seed = state.seed;
  }

  public toState(): State {
    return {
      layout: this.layout,
      tiles: this.tiles,
      players: this.players,
      bombs: this.bombs,
      blasts: this.blasts,
      tick: this.tick,
      closed: this.closed,
      seed: this.seed,
    };
  }

  public updatePlayers(inputs: ReadonlyMap<number, Input>): void {
    this.players = this.players.map((player) => {
      if (!player.alive) {
        return player;
      }
      const input = inputs.get(player.slot) ?? IDLE;
      if (input.bomb) {
        this.placeBomb(player);
      }
      return this.collect(move(this.toState(), player, input.direction));
    });
  }

  public updateBombs(): void {
    const burning = this.burning();
    const due = this.bombs
      .map((bomb) => ({ ...bomb, fuse: bomb.fuse - 1 }))
      .filter((bomb) => bomb.fuse <= 0 || burning.has(bomb.cell));
    this.bombs = this.bombs
      .filter((bomb) => !due.some((other) => other.cell === bomb.cell))
      .map((bomb) => ({ ...bomb, fuse: bomb.fuse - 1 }));
    this.detonate(due);
  }

  public updateBlasts(): void {
    const remaining: Blast[] = [];
    for (const blast of this.blasts) {
      if (blast.ttl > 1) {
        remaining.push({ ...blast, ttl: blast.ttl - 1 });
        continue;
      }
      for (const reveal of blast.reveals) {
        if (this.tiles[reveal.cell] === Arena.Tile.Floor) {
          this.tiles[reveal.cell] = reveal.tile;
        }
      }
    }
    this.blasts = remaining;
  }

  public closeArena(): void {
    if (
      this.tick < SUDDEN_DEATH_TICK ||
      (this.tick - SUDDEN_DEATH_TICK) % CLOSING_INTERVAL_TICKS !== 0
    ) {
      return;
    }
    const cell = this.layout.closingOrder[this.closed];
    if (cell === undefined) {
      return;
    }
    this.closed += 1;
    this.tiles[cell] = Arena.Tile.Wall;
    this.bombs = this.bombs.filter((bomb) => bomb.cell !== cell);
    this.players = this.players.map((player) =>
      cellUnder(this.layout, player) === cell
        ? { ...player, alive: false, moving: null }
        : player,
    );
  }

  public burnPlayers(): void {
    const burning = this.burning();
    this.players = this.players.map((player) =>
      player.alive && burning.has(cellUnder(this.layout, player))
        ? { ...player, alive: false, moving: null }
        : player,
    );
  }

  private burning(): Set<number> {
    return burningCells(this.toState());
  }

  private placeBomb(player: Player): void {
    const cell = cellUnder(this.layout, player);
    const owned = this.bombs.filter((bomb) => bomb.slot === player.slot);
    if (
      owned.length >= player.capacity ||
      this.bombs.some((bomb) => bomb.cell === cell) ||
      this.tiles[cell] === Arena.Tile.Wall
    ) {
      return;
    }
    this.bombs.push({
      cell,
      slot: player.slot,
      range: player.range,
      fuse: FUSE_TICKS,
    });
  }

  private collect(player: Player): Player {
    const cell = cellUnder(this.layout, player);
    const tile = this.tiles[cell];
    if (tile === undefined || !Arena.isPowerUp(tile)) {
      return player;
    }
    this.tiles[cell] = Arena.Tile.Floor;
    switch (tile) {
      case Arena.Tile.BombUp: {
        return {
          ...player,
          capacity: Math.min(player.capacity + 1, MAX_CAPACITY),
        };
      }
      case Arena.Tile.RangeUp: {
        return { ...player, range: Math.min(player.range + 1, MAX_RANGE) };
      }
      case Arena.Tile.SpeedUp: {
        return { ...player, speed: Math.min(player.speed + 1, MAX_SPEED) };
      }
      case Arena.Tile.Floor:
      case Arena.Tile.Wall:
      case Arena.Tile.Crate: {
        return player;
      }
    }
  }

  private detonate(initial: readonly Bomb[]): void {
    const queue = [...initial];
    const struck = new Set<number>();
    for (let bomb = queue.shift(); bomb !== undefined; bomb = queue.shift()) {
      const arms: number[] = [];
      const reveals: Reveal[] = [];
      for (const direction of Arena.DIRECTIONS) {
        arms.push(this.reach(bomb, direction, struck, reveals, queue));
      }
      this.blasts.push({
        cell: bomb.cell,
        slot: bomb.slot,
        arms,
        ttl: BLAST_TICKS,
        reveals,
      });
    }
  }

  private reach(
    bomb: Bomb,
    direction: Arena.Direction,
    struck: Set<number>,
    reveals: Reveal[],
    queue: Bomb[],
  ): number {
    let cell = bomb.cell;
    for (let length = 1; length <= bomb.range; length++) {
      const next = Arena.neighbor(this.layout, cell, direction);
      const tile = next === null ? undefined : this.tiles[next];
      if (next === null || tile === undefined || tile === Arena.Tile.Wall) {
        return length - 1;
      }
      cell = next;
      if (struck.has(cell)) {
        return length;
      }
      if (this.strike(cell, tile, reveals, queue)) {
        struck.add(cell);
        return length;
      }
    }
    return bomb.range;
  }

  private strike(
    cell: number,
    tile: Arena.Tile,
    reveals: Reveal[],
    queue: Bomb[],
  ): boolean {
    const bomb = this.bombs.find((candidate) => candidate.cell === cell);
    if (bomb !== undefined) {
      this.bombs = this.bombs.filter((candidate) => candidate !== bomb);
      queue.push(bomb);
      return true;
    }
    if (tile === Arena.Tile.Crate) {
      this.tiles[cell] = Arena.Tile.Floor;
      const reveal = this.rollPowerUp();
      if (reveal !== null) {
        reveals.push({ cell, tile: reveal });
      }
      return true;
    }
    if (Arena.isPowerUp(tile)) {
      this.tiles[cell] = Arena.Tile.Floor;
      return true;
    }
    return false;
  }

  private rollPowerUp(): Arena.Tile | null {
    const chance = Random.next(this.seed);
    const kind = Random.integer(chance.seed, Arena.POWER_UPS.length);
    this.seed = kind.seed;
    if (chance.value >= POWER_UP_CHANCE) {
      return null;
    }
    return Arena.POWER_UPS[kind.value] ?? null;
  }
}

function move(
  state: State,
  player: Player,
  wanted: Arena.Direction | null,
): Player {
  let current = player;
  let budget = speedOf(player);
  let last = player.moving;
  let travelled: Arena.Direction | null = null;
  for (let leg = 0; leg < MAX_LEGS && budget > ALIGNED; leg++) {
    const direction = heading(state, current, last, wanted);
    if (direction === null) {
      break;
    }
    const target = nextCenter(current, direction);
    const distance =
      Math.abs(target.x - current.x) + Math.abs(target.y - current.y);
    last = direction;
    travelled = direction;
    if (budget < distance) {
      const { dx, dy } = Arena.offsetOf(direction);
      current = {
        ...current,
        x: current.x + dx * budget,
        y: current.y + dy * budget,
      };
      break;
    }
    budget -= distance;
    const arrived = { ...current, x: target.x, y: target.y };
    const exit = portalExit(state, arrived);
    current = exit ?? arrived;
    if (exit !== null) {
      break;
    }
  }
  return {
    ...current,
    facing: travelled ?? wanted ?? player.facing,
    moving: travelled,
  };
}

function heading(
  state: State,
  player: Player,
  last: Arena.Direction | null,
  wanted: Arena.Direction | null,
): Arena.Direction | null {
  if (centered(player)) {
    const onIce = state.layout.ice[cellUnder(state.layout, player)] === true;
    if (wanted !== null && open(state, player, wanted)) {
      return wanted;
    }
    if (
      last !== null &&
      (wanted !== null || onIce) &&
      open(state, player, last)
    ) {
      return last;
    }
    return null;
  }
  const committed = last ?? player.facing;
  const back = opposite(committed);
  if (wanted === back && open(state, player, back)) {
    return back;
  }
  if (open(state, player, committed)) {
    return committed;
  }
  return open(state, player, back) ? back : null;
}

function centered(player: Pick<Player, "x" | "y">): boolean {
  return (
    Math.abs(player.x - (Math.floor(player.x) + HALF)) <= ALIGNED &&
    Math.abs(player.y - (Math.floor(player.y) + HALF)) <= ALIGNED
  );
}

function nextCenter(
  player: Pick<Player, "x" | "y">,
  direction: Arena.Direction,
): { x: number; y: number } {
  const { dx, dy } = Arena.offsetOf(direction);
  return { x: towards(player.x, dx), y: towards(player.y, dy) };
}

function towards(value: number, sign: number): number {
  const fromCenter = value - HALF;
  if (sign > 0) {
    return Math.floor(fromCenter + ALIGNED) + 1 + HALF;
  }
  if (sign < 0) {
    return Math.ceil(fromCenter - ALIGNED) - 1 + HALF;
  }
  return value;
}

function open(
  state: State,
  player: Player,
  direction: Arena.Direction,
): boolean {
  const target = nextCenter(player, direction);
  return passable(state, player, Math.floor(target.x), Math.floor(target.y));
}

function opposite(direction: Arena.Direction): Arena.Direction {
  switch (direction) {
    case Arena.Direction.Up: {
      return Arena.Direction.Down;
    }
    case Arena.Direction.Right: {
      return Arena.Direction.Left;
    }
    case Arena.Direction.Down: {
      return Arena.Direction.Up;
    }
    case Arena.Direction.Left: {
      return Arena.Direction.Right;
    }
  }
}

function passable(
  state: State,
  player: Player,
  column: number,
  row: number,
): boolean {
  if (
    column < 0 ||
    row < 0 ||
    column >= state.layout.cols ||
    row >= state.layout.rows
  ) {
    return false;
  }
  const cell = Arena.cellOf(state.layout, column, row);
  const tile = state.tiles[cell];
  if (tile === undefined || Arena.isSolid(tile)) {
    return false;
  }
  if (cell === cellUnder(state.layout, player)) {
    return true;
  }
  return !state.bombs.some((bomb) => bomb.cell === cell);
}

function portalExit(state: State, arrived: Player): Player | null {
  const partner = state.layout.portals.get(cellUnder(state.layout, arrived));
  if (partner === undefined) {
    return null;
  }
  return {
    ...arrived,
    x: Arena.columnOf(state.layout, partner) + HALF,
    y: Arena.rowOf(state.layout, partner) + HALF,
  };
}
