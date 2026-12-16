import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Random from "#/src/games/fuse-blobs/game/random.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";

export enum Difficulty {
  Easy = "easy",
  Normal = "normal",
  Hard = "hard",
}

export const DIFFICULTIES: readonly Difficulty[] = [
  Difficulty.Easy,
  Difficulty.Normal,
  Difficulty.Hard,
];

export interface Brain {
  readonly difficulty: Difficulty;
  readonly seed: Random.Seed;
  readonly wait: number;
  readonly target: number | null;
}

interface Profile {
  readonly thinkEvery: number;
  readonly chainAware: boolean;
  readonly huntRadius: number;
  readonly bombChance: number;
  readonly wanderChance: number;
  readonly margin: number;
}

const PROFILES: Readonly<Record<Difficulty, Profile>> = {
  [Difficulty.Easy]: {
    thinkEvery: 10,
    chainAware: false,
    huntRadius: 0,
    bombChance: 0.3,
    wanderChance: 0.35,
    margin: 0,
  },
  [Difficulty.Normal]: {
    thinkEvery: 5,
    chainAware: true,
    huntRadius: 5,
    bombChance: 0.7,
    wanderChance: 0.08,
    margin: 3,
  },
  [Difficulty.Hard]: {
    thinkEvery: 2,
    chainAware: true,
    huntRadius: 40,
    bombChance: 1,
    wanderChance: 0,
    margin: 5,
  },
};

const CENTERED = 0.5;

const HALF = 0.5;

const ALIGNED = 1e-6;

interface Path {
  readonly first: Arena.Direction | null;
  readonly cell: number;
  readonly length: number;
}

interface Plan {
  readonly target: number | null;
  readonly bomb: boolean;
}

interface View {
  readonly round: Round.State;
  readonly me: Round.Player;
  readonly here: number;
  readonly danger: ReadonlyMap<number, number>;
  readonly pace: number;
  readonly profile: Profile;
}

export function create(difficulty: Difficulty, seed: Random.Seed): Brain {
  return { difficulty, seed, wait: 0, target: null };
}

export function think(
  brain: Brain,
  round: Round.State,
  slot: number,
): { brain: Brain; input: Round.Input } {
  const me = round.players.find((player) => player.slot === slot);
  if (me?.alive !== true) {
    return { brain, input: Round.IDLE };
  }
  const profile = PROFILES[brain.difficulty];
  const view: View = {
    round,
    me,
    here: Round.cellUnder(round.layout, me),
    danger: dangerOf(round, round.bombs, profile.chainAware),
    pace: 1 / Round.speedOf(me),
    profile,
  };
  if (brain.wait > 0) {
    return {
      brain: { ...brain, wait: brain.wait - 1 },
      input: { direction: steer(view, brain.target), bomb: false },
    };
  }
  const roll = Random.next(brain.seed);
  const pick = Random.next(roll.seed);
  const plan = decide(view, brain.target, roll.value, pick.value);
  return {
    brain: {
      ...brain,
      seed: pick.seed,
      wait: profile.thinkEvery - 1,
      target: plan.target,
    },
    input: { direction: steer(view, plan.target), bomb: plan.bomb },
  };
}

function decide(
  view: View,
  target: number | null,
  roll: number,
  pick: number,
): Plan {
  if (view.danger.has(view.here)) {
    return { target: escape(view), bomb: false };
  }
  if (target !== null && stillWorthIt(view, target)) {
    return { target, bomb: false };
  }
  if (roll < view.profile.bombChance && worthBombing(view)) {
    const refuge = refugeAfterBombing(view);
    if (refuge !== null) {
      return { target: refuge, bomb: true };
    }
  }
  if (roll < view.profile.wanderChance) {
    return { target: wander(view, pick), bomb: false };
  }
  return { target: seek(view), bomb: false };
}

function stillWorthIt(view: View, target: number): boolean {
  if (target === view.here) {
    return !centered(view.me);
  }
  return (
    walkable(view.round, target, view.here) &&
    !view.danger.has(target) &&
    route(view, target) !== null
  );
}

function centered(me: Round.Player): boolean {
  const tolerance = Round.speedOf(me) * CENTERED;
  return (
    Math.abs(me.x - (Math.floor(me.x) + HALF)) < tolerance &&
    Math.abs(me.y - (Math.floor(me.y) + HALF)) < tolerance
  );
}

function steer(view: View, target: number | null): Arena.Direction | null {
  if (target === null) {
    return null;
  }
  if (target !== view.here) {
    return route(view, target)?.first ?? null;
  }
  const dx = Math.floor(view.me.x) + HALF - view.me.x;
  const dy = Math.floor(view.me.y) + HALF - view.me.y;
  const toCenter = towardsCenter(dx, dy);
  return toCenter === view.me.moving ? null : toCenter;
}

function towardsCenter(dx: number, dy: number): Arena.Direction | null {
  if (Math.abs(dx) > ALIGNED) {
    return dx > 0 ? Arena.Direction.Right : Arena.Direction.Left;
  }
  if (Math.abs(dy) > ALIGNED) {
    return dy > 0 ? Arena.Direction.Down : Arena.Direction.Up;
  }
  return null;
}

function route(view: View, target: number): Path | null {
  return (
    search(view, view.profile.margin, (cell) => cell === target) ??
    search(view, 0, (cell) => cell === target)
  );
}

function dangerOf(
  round: Round.State,
  bombs: readonly Round.Bomb[],
  chainAware: boolean,
): Map<number, number> {
  const danger = new Map<number, number>();
  for (const cell of Round.burningCells(round)) {
    danger.set(cell, 0);
  }
  const fuses = new Map(bombs.map((bomb) => [bomb.cell, bomb.fuse]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const bomb of bombs) {
      changed = spread(round, bomb, danger, fuses, chainAware) || changed;
    }
  }
  return danger;
}

function spread(
  round: Round.State,
  bomb: Round.Bomb,
  danger: Map<number, number>,
  fuses: Map<number, number>,
  chainAware: boolean,
): boolean {
  const fuse = fuses.get(bomb.cell) ?? bomb.fuse;
  let changed = false;
  for (const cell of reachOf(round, bomb)) {
    if ((danger.get(cell) ?? Infinity) > fuse) {
      danger.set(cell, fuse);
    }
    const other = fuses.get(cell);
    if (chainAware && other !== undefined && other > fuse) {
      fuses.set(cell, fuse);
      changed = true;
    }
  }
  return changed;
}

function reachOf(round: Round.State, bomb: Round.Bomb): number[] {
  const cells = [bomb.cell];
  for (const direction of Arena.DIRECTIONS) {
    let cell = bomb.cell;
    for (let length = 1; length <= bomb.range; length++) {
      const next = Arena.neighbor(round.layout, cell, direction);
      const tile = next === null ? undefined : round.tiles[next];
      if (next === null || tile === undefined || tile === Arena.Tile.Wall) {
        break;
      }
      cell = next;
      cells.push(cell);
      if (tile !== Arena.Tile.Floor) {
        break;
      }
    }
  }
  return cells;
}

function walkable(round: Round.State, cell: number, here: number): boolean {
  const tile = round.tiles[cell];
  if (tile === undefined || Arena.isSolid(tile)) {
    return false;
  }
  return cell === here || !round.bombs.some((bomb) => bomb.cell === cell);
}

function safeAt(
  danger: ReadonlyMap<number, number>,
  cell: number,
  arrival: number,
  pace: number,
  margin: number,
): boolean {
  const burnsAt = danger.get(cell);
  if (burnsAt === undefined) {
    return true;
  }
  if (burnsAt > arrival + pace + margin) {
    return true;
  }
  return burnsAt + Round.BLAST_TICKS + margin < arrival;
}

function search(
  view: View,
  margin: number,
  goal: (cell: number, length: number) => boolean,
): Path | null {
  const queue: Path[] = [{ first: null, cell: view.here, length: 0 }];
  const seen = new Set([view.here]);
  for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
    if (goal(path.cell, path.length)) {
      return path;
    }
    for (const direction of Arena.DIRECTIONS) {
      const next = Arena.neighbor(view.round.layout, path.cell, direction);
      const arrival = (path.length + 1) * view.pace;
      if (
        next !== null &&
        !seen.has(next) &&
        walkable(view.round, next, view.here) &&
        safeAt(view.danger, next, arrival, view.pace, margin)
      ) {
        seen.add(next);
        queue.push({
          first: path.first ?? direction,
          cell: next,
          length: path.length + 1,
        });
      }
    }
  }
  return null;
}

function escape(view: View): number | null {
  const safe = (cell: number): boolean => !view.danger.has(cell);
  const path =
    search(view, view.profile.margin, safe) ??
    search(view, 0, safe) ??
    search(view, -view.pace, safe);
  if (path !== null) {
    return path.cell;
  }
  return leastDangerousNeighbor(view);
}

function leastDangerousNeighbor(view: View): number | null {
  let best: number | null = null;
  let latest = view.danger.get(view.here) ?? 0;
  for (const direction of Arena.DIRECTIONS) {
    const next = Arena.neighbor(view.round.layout, view.here, direction);
    const burnsAt =
      next === null ? -1 : (view.danger.get(next) ?? Number.MAX_VALUE);
    if (
      next !== null &&
      walkable(view.round, next, view.here) &&
      burnsAt >= latest
    ) {
      best = next;
      latest = burnsAt;
    }
  }
  return best;
}

function refugeAfterBombing(view: View): number | null {
  const bombs = [
    ...view.round.bombs,
    {
      cell: view.here,
      slot: view.me.slot,
      range: view.me.range,
      fuse: Round.FUSE_TICKS,
    },
  ];
  const round = { ...view.round, bombs };
  const danger = dangerOf(round, bombs, view.profile.chainAware);
  const path = search(
    { ...view, round, danger },
    view.profile.margin,
    (cell) => !danger.has(cell),
  );
  return path?.cell ?? null;
}

function worthBombing(view: View): boolean {
  const { round, me, here } = view;
  const owned = round.bombs.filter((bomb) => bomb.slot === me.slot).length;
  if (owned >= me.capacity || round.bombs.some((bomb) => bomb.cell === here)) {
    return false;
  }
  const reach = reachOf(round, {
    cell: here,
    slot: me.slot,
    range: me.range,
    fuse: Round.FUSE_TICKS,
  });
  const hitsCrate = reach.some(
    (cell) => round.tiles[cell] === Arena.Tile.Crate,
  );
  const hitsEnemy =
    view.profile.huntRadius > 0 &&
    Round.alive(round).some(
      (player) =>
        player.slot !== me.slot &&
        reach.includes(Round.cellUnder(round.layout, player)),
    );
  return hitsCrate || hitsEnemy;
}

function seek(view: View): number | null {
  const { round, me, here, danger, profile } = view;
  const enemies = new Set(
    Round.alive(round)
      .filter((player) => player.slot !== me.slot)
      .map((player) => Round.cellUnder(round.layout, player)),
  );
  const path = search(view, profile.margin, (cell, length) => {
    if (cell === here || danger.has(cell)) {
      return false;
    }
    const tile = round.tiles[cell];
    if (tile !== undefined && Arena.isPowerUp(tile)) {
      return true;
    }
    if (length <= profile.huntRadius && nearAny(round, cell, enemies)) {
      return true;
    }
    return nextToCrate(round, cell);
  });
  return path?.cell ?? null;
}

function wander(view: View, pick: number): number | null {
  const options = Arena.DIRECTIONS.flatMap((direction) => {
    const next = Arena.neighbor(view.round.layout, view.here, direction);
    return next !== null &&
      walkable(view.round, next, view.here) &&
      !view.danger.has(next)
      ? [next]
      : [];
  });
  return options[Math.floor(pick * options.length)] ?? null;
}

function nearAny(
  round: Round.State,
  cell: number,
  targets: ReadonlySet<number>,
): boolean {
  if (targets.has(cell)) {
    return true;
  }
  return Arena.DIRECTIONS.some((direction) => {
    const next = Arena.neighbor(round.layout, cell, direction);
    return next !== null && targets.has(next);
  });
}

function nextToCrate(round: Round.State, cell: number): boolean {
  return Arena.DIRECTIONS.some((direction) => {
    const next = Arena.neighbor(round.layout, cell, direction);
    return next !== null && round.tiles[next] === Arena.Tile.Crate;
  });
}
