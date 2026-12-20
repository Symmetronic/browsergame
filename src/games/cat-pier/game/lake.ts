import {
  CAMERA,
  HEIGHTS,
  LAKE,
  PIERS,
  type Team,
} from "#/src/games/cat-pier/game/tuning.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Look {
  readonly yaw: number;
  readonly pitch: number;
}

const HORIZON = -0.012;

const ROD = { reach: 1.5, height: 1.3 } as const;

export function inLake(p: Pick<Point, "x" | "z">, margin = 0): boolean {
  const dx = (p.x - LAKE.cx) / (LAKE.rx - margin);
  const dz = (p.z - LAKE.cz) / (LAKE.rz - margin);
  return dx * dx + dz * dz < 1;
}

export function flatDistance(
  a: Pick<Point, "x" | "z">,
  b: Pick<Point, "x" | "z">,
): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function catPosition(team: Team): Point {
  const pier = PIERS[team];
  return { x: pier.x, y: HEIGHTS.dock, z: pier.z };
}

export function homeLook(team: Team): Look {
  return { yaw: PIERS[team].yaw, pitch: -0.2 };
}

function forward(look: Look): Point {
  const c = Math.cos(look.pitch);
  return {
    x: -Math.sin(look.yaw) * c,
    y: Math.sin(look.pitch),
    z: -Math.cos(look.yaw) * c,
  };
}

export function cameraPosition(team: Team, look: Look): Point {
  const cat = catPosition(team);
  const s = Math.sin(look.yaw);
  const c = Math.cos(look.yaw);
  return {
    x: cat.x + CAMERA.side * c + CAMERA.back * s,
    y: cat.y + CAMERA.up,
    z: cat.z - CAMERA.side * s + CAMERA.back * c,
  };
}

export function aimPoint(team: Team, look: Look): Point | null {
  const from = cameraPosition(team, look);
  const dir = forward(look);
  if (dir.y > HORIZON) {
    return null;
  }
  const t = (HEIGHTS.water - from.y) / dir.y;
  return { x: from.x + dir.x * t, y: HEIGHTS.water, z: from.z + dir.z * t };
}

export function angleTo(team: Team, look: Look, target: Point): number {
  const from = cameraPosition(team, look);
  const dir = forward(look);
  const tx = target.x - from.x;
  const ty = target.y - from.y;
  const tz = target.z - from.z;
  const length = Math.hypot(tx, ty, tz);
  if (length === 0) {
    return 0;
  }
  const dot = (dir.x * tx + dir.y * ty + dir.z * tz) / length;
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

export function randomLakePoint(
  random: () => number,
  near: Pick<Point, "x" | "z">,
  minDistance: number,
  maxDistance: number,
): Point {
  const tries = 80;
  const margin = 2.5;
  const spread = 2;
  for (let i = 0; i < tries; i++) {
    const x = LAKE.cx + (random() * spread - 1) * LAKE.rx;
    const z = LAKE.cz + (random() * spread - 1) * LAKE.rz;
    const d = flatDistance({ x, z }, near);
    if (inLake({ x, z }, margin) && d >= minDistance && d <= maxDistance) {
      return { x, y: HEIGHTS.fish, z };
    }
  }
  return { x: LAKE.cx, y: HEIGHTS.fish, z: LAKE.cz };
}

export function rodTip(team: Team, look: Look): Point {
  const cat = catPosition(team);
  return {
    x: cat.x - Math.sin(look.yaw) * ROD.reach,
    y: cat.y + ROD.height,
    z: cat.z - Math.cos(look.yaw) * ROD.reach,
  };
}
