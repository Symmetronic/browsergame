import {
  flatDistance,
  inLake,
  randomLakePoint,
  type Point,
} from "#/src/games/cat-pier/game/lake.ts";
import {
  FEEL,
  HEIGHTS,
  LAKE,
  MATCH,
  SPECIES,
  type Team,
} from "#/src/games/cat-pier/game/tuning.ts";

export enum Mode {
  Wander = "wander",
  Bait = "bait",
  Hooked = "hooked",
  Carried = "carried",
}

export interface Swimmer {
  readonly random: () => number;
  readonly lights: () => readonly Point[];
  readonly homes: () => readonly Point[];
  readonly ripple: (p: Point, size: number) => void;
}

const FLEE_SECONDS = 1.8;
const FLEE_SPEED = 2.2;
const BAIT_SPEED = 0.8;
const BAIT_FLOOR = 0.9;
const WANDER_SPEED = 0.5;
const STEER = 2;
const ARRIVE = 1.2;
const RETARGET_MIN = 4;
const RETARGET_MAX = 10;
const SHORE_MARGIN = 1.5;
const SHORE_PUSH = 2;
const SHORE_TURN = 3;
const JUMP_SECONDS = 0.9;
const JUMP_TILT = 1.2;
const JUMP_FIRST = 1;
const JUMP_MIN = 6;
const JUMP_MAX = 16;
const BOB = 0.05;
const BOB_RATE = 0.3;
const WOBBLE_RATE = 8;
const FLEE_REACH = 6;
const STILL = 0.0004;
const NEAR_TARGET = 1;
const HALF = 0.5;
const SMALL_RIPPLE = 0.5;
const SPLASH = 0.9;

function pickSpecies(random: () => number): number {
  const total = SPECIES.reduce((sum, s) => sum + s.weight, 0);
  let r = random() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    r -= SPECIES[i]?.weight ?? 0;
    if (r <= 0) {
      return i;
    }
  }
  return 0;
}

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

function pickOne<T>(random: () => number, list: readonly T[]): T | undefined {
  return list[Math.floor(random() * list.length)];
}

export class Fish {
  public readonly species: number;
  public x: number;
  public y: number;
  public z: number;
  public yaw = 0;
  public pitch = 0;
  public mode = Mode.Wander;
  public baitFor: Team | null = null;
  public fleeTime = 0;
  public jumpTime = -1;
  private vx = 0;
  private vz = 0;
  private target: Point;
  private retarget = 0;
  private fleeFrom: Point = { x: 0, y: 0, z: 0 };
  private nextJump: number;
  private wobble: number;

  public constructor(
    public readonly id: number,
    private readonly swimmer: Swimmer,
    near: Point,
  ) {
    const random = swimmer.random;
    const start = randomLakePoint(
      random,
      near,
      MATCH.minFishDistance,
      MATCH.maxFishDistance,
    );
    this.species = pickSpecies(random);
    this.x = start.x;
    this.y = start.y;
    this.z = start.z;
    this.target = start;
    this.nextJump = between(random, JUMP_FIRST, JUMP_MAX);
    this.wobble = random();
  }

  public get pos(): Point {
    return { x: this.x, y: this.y, z: this.z };
  }

  public free(): boolean {
    return this.mode === Mode.Wander && this.jumpTime < 0 && this.fleeTime <= 0;
  }

  public scare(from: Point): void {
    this.mode = Mode.Wander;
    this.baitFor = null;
    this.fleeTime = FLEE_SECONDS;
    this.fleeFrom = from;
  }

  public lure(team: Team, at: Point): void {
    this.mode = Mode.Bait;
    this.baitFor = team;
    this.target = { x: at.x, y: HEIGHTS.fish, z: at.z };
  }

  public hook(): void {
    this.mode = Mode.Hooked;
    this.jumpTime = -1;
  }

  public carry(): void {
    this.mode = Mode.Carried;
  }

  public place(at: Point, yaw: number): void {
    this.x = at.x;
    this.y = at.y;
    this.z = at.z;
    this.yaw = yaw;
    this.pitch = 0;
  }

  public swim(dt: number): void {
    this.wobble += dt * WOBBLE_RATE;
    if (this.mode === Mode.Hooked || this.mode === Mode.Carried) {
      return;
    }
    const { target, speed } = this.desire(dt);
    const dx = target.x - this.x;
    const dz = target.z - this.z;
    const distance = Math.hypot(dx, dz);
    const scale =
      distance > STILL
        ? (speed * Math.min(1, distance / ARRIVE)) / distance
        : 0;
    const k = Math.min(1, dt * STEER);
    this.vx += (dx * scale - this.vx) * k;
    this.vz += (dz * scale - this.vz) * k;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (!inLake(this, SHORE_MARGIN)) {
      const cx = LAKE.cx - this.x;
      const cz = LAKE.cz - this.z;
      const n = Math.hypot(cx, cz) || 1;
      this.x += (cx / n) * dt * SHORE_PUSH;
      this.z += (cz / n) * dt * SHORE_PUSH;
      this.vx += (cx / n) * dt * SHORE_TURN;
      this.vz += (cz / n) * dt * SHORE_TURN;
    }
    this.jump(dt);
    if (this.vx * this.vx + this.vz * this.vz > STILL) {
      this.yaw = Math.atan2(this.vx, this.vz);
    }
  }

  private wanderTarget(): Point {
    const random = this.swimmer.random;
    const lit = pickOne(random, this.swimmer.lights());
    if (lit !== undefined && random() < FEEL.lightsPull) {
      return randomLakePoint(
        random,
        lit,
        MATCH.minFishDistance,
        FEEL.lightsRadius,
      );
    }
    const home = pickOne(random, this.swimmer.homes()) ?? this.pos;
    return randomLakePoint(
      random,
      home,
      MATCH.minFishDistance,
      MATCH.maxFishDistance,
    );
  }

  private desire(dt: number): { target: Point; speed: number } {
    const base = SPECIES[this.species]?.speed ?? 1;
    if (this.fleeTime > 0) {
      this.fleeTime -= dt;
      let ax = this.x - this.fleeFrom.x;
      let az = this.z - this.fleeFrom.z;
      if (Math.hypot(ax, az) < STILL) {
        ax = this.swimmer.random() - HALF;
        az = this.swimmer.random() - HALF;
      }
      const n = Math.hypot(ax, az) || 1;
      return {
        target: {
          x: this.x + (ax / n) * FLEE_REACH,
          y: this.y,
          z: this.z + (az / n) * FLEE_REACH,
        },
        speed: base * FLEE_SPEED,
      };
    }
    if (this.mode === Mode.Bait) {
      return {
        target: this.target,
        speed: Math.max(BAIT_FLOOR, base * BAIT_SPEED),
      };
    }
    this.retarget -= dt;
    if (this.retarget <= 0 || flatDistance(this, this.target) < NEAR_TARGET) {
      this.target = this.wanderTarget();
      this.retarget = between(this.swimmer.random, RETARGET_MIN, RETARGET_MAX);
    }
    return { target: this.target, speed: base * WANDER_SPEED };
  }

  private jump(dt: number): void {
    this.y = HEIGHTS.fish + Math.sin(this.wobble * BOB_RATE) * BOB;
    this.pitch = 0;
    if (this.jumpTime >= 0) {
      this.jumpTime += dt;
      const k = Math.min(1, this.jumpTime / JUMP_SECONDS);
      this.y = HEIGHTS.fish + HEIGHTS.jump * Math.sin(Math.PI * k);
      this.pitch = Math.cos(Math.PI * k) * JUMP_TILT;
      if (k >= 1) {
        this.jumpTime = -1;
        this.swimmer.ripple(this.pos, SPLASH);
      }
      return;
    }
    if (this.mode !== Mode.Wander) {
      return;
    }
    this.nextJump -= dt;
    if (this.nextJump <= 0) {
      this.nextJump = between(this.swimmer.random, JUMP_MIN, JUMP_MAX);
      this.jumpTime = 0;
      this.swimmer.ripple(this.pos, SMALL_RIPPLE);
    }
  }
}
