import { Random } from "#/src/games/gears-and-goo/game/random.ts";
import { Attack, Style } from "#/src/games/gears-and-goo/game/rules.ts";
import type { Painter } from "#/src/games/gears-and-goo/view/art.ts";
import {
  HULL,
  alpha,
  type Tint,
} from "#/src/games/gears-and-goo/view/palette.ts";

export const DEPTH = 0.62;

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly h: number;
}

enum Bit {
  Drop = "drop",
  Shard = "shard",
  Bolt = "bolt",
  Smoke = "smoke",
  Spark = "spark",
  Ring = "ring",
  Flash = "flash",
}

interface Particle {
  readonly kind: Bit;
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  life: number;
  readonly max: number;
  size: number;
  readonly color: string;
  rot: number;
  vr: number;
  readonly splat: string | null;
}

interface Shot {
  readonly attack: Attack;
  readonly from: Point;
  readonly to: Point;
  readonly arc: number;
  readonly duration: number;
  readonly tint: Tint;
  readonly volley: number;
  t: number;
}

interface Beam {
  readonly from: Point;
  readonly to: Point;
  life: number;
  readonly max: number;
  readonly width: number;
  readonly tint: Tint;
}

interface Decal {
  readonly goo: boolean;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly seed: number;
  readonly color: string;
  fade: number;
}

interface Burst {
  readonly kind: Bit;
  readonly at: Point;
  readonly count: number;
  readonly speed: number;
  readonly life: number;
  readonly size: number;
  readonly color: string;
  readonly up: number;
  readonly splat?: string;
}

const LIMIT = { particles: 700, decals: 140 } as const;
const PHYSICS = {
  gravity: 520,
  bounce: -0.3,
  damp: 0.5,
  sparkDrag: 0.02,
  smokeGrow: 10,
  ringGrow: 60,
  spread: 0.7,
  low: 0.3,
  lowLife: 0.6,
  lowSize: 0.6,
  spinRange: 10,
  splatChance: 0.4,
  splatSize: 0.8,
  fadeSeconds: 12,
  fadeBoost: 1.6,
  sparkTail: 0.025,
  sparkLift: 0.02,
} as const;
const SHOT = {
  globSpeed: 260,
  boltSpeed: 650,
  plasmaSpeed: 340,
  minDuration: 0.08,
  globArc: 30,
  globArcPerDistance: 0.18,
  plasmaArc: 14,
  arcScale: 4,
  volleyDelay: 0.07,
  trail: 3,
  trailStep: 0.04,
  boltLength: 12,
  beamLife: 0.24,
  beamWidth: 3,
  towerBeamWidth: 4,
} as const;
const DECAL = {
  satellites: 5,
  step: 1.9,
  reach: 1.15,
  wobble: 0.35,
  size: 0.16,
  sizeSwing: 0.08,
  depth: 0.9,
  satelliteDepth: 0.14,
} as const;
const F = {
  dropBase: 10,
  bigRadius: 12,
  manyShards: 9,
  fewShards: 4,
  shard: 0.35,
  gooFlash: 2.6,
  scorch: 1.3,
  techFlash: 3.6,
  dropRx: 0.7,
  dropRy: 0.9,
  glint: 0.2,
  glintY: 0.3,
  smokeRy: 0.8,
  smoke: 0.35,
  beamOuter: 0.35,
  beamWide: 4,
  beamMid: 0.7,
  beamMidWidth: 1.8,
  beamCore: 0.6,
  hitGlow: 16,
  hitGlowMin: 6,
  globGlintX: 1.2,
  globGlintY: 1.4,
  trailShrink: 0.6,
  trailAlpha: 0.5,
  trailFade: 0.12,
  scorchAlpha: 0.55,
  gooAlpha: 0.8,
  seedSpin: 3,
} as const;
const TECH_FLASH = "#bfe4ff";
const GOO_FLASH = "#ffb060";
const SPARK_COLOR = "#cfeaff";

export class Effects {
  private particles: Particle[] = [];
  private shots: Shot[] = [];
  private beams: Beam[] = [];
  private decals: Decal[] = [];
  private readonly random = new Random(Date.now() % LIMIT.particles);

  public get busy(): number {
    return this.particles.length;
  }

  public clear(): void {
    this.particles = [];
    this.shots = [];
    this.beams = [];
    this.decals = [];
  }

  public death(style: Style, at: Point, radius: number, tint: Tint): void {
    if (style === Style.Goo) {
      this.decal({
        goo: true,
        x: at.x,
        y: at.y,
        r: radius * DECAL.reach,
        color: tint.dark,
      });
      this.burst({
        kind: Bit.Drop,
        at,
        count: F.dropBase + Math.round(radius),
        speed: 170,
        life: 0.9,
        size: 3.5,
        color: tint.main,
        up: 190,
        splat: tint.dark,
      });
      this.burst({
        kind: Bit.Shard,
        at,
        count: radius > F.bigRadius ? F.manyShards : F.fewShards,
        speed: 130,
        life: 1.3,
        size: radius * F.shard,
        color: tint.main,
        up: 210,
      });
      this.flash({
        at,
        size: radius * F.gooFlash,
        color: GOO_FLASH,
        life: 0.18,
      });
      return;
    }
    this.decal({
      goo: false,
      x: at.x,
      y: at.y,
      r: radius * F.scorch,
      color: "#0a0806",
    });
    this.burst({
      kind: Bit.Bolt,
      at,
      count: 11,
      speed: 160,
      life: 1.5,
      size: 3.2,
      color: HULL.mid,
      up: 230,
    });
    this.burst({
      kind: Bit.Spark,
      at,
      count: 14,
      speed: 330,
      life: 0.35,
      size: 2,
      color: tint.glow,
      up: 60,
    });
    this.ring({ at, color: tint.glow, life: 0.45, size: 4 });
    this.flash({
      at,
      size: radius * F.techFlash,
      color: TECH_FLASH,
      life: 0.25,
    });
    this.burst({
      kind: Bit.Smoke,
      at,
      count: 5,
      speed: 12,
      life: 1.8,
      size: 7,
      color: "#4a4540",
      up: 30,
    });
  }

  public capture(at: Point, tint: Tint): void {
    this.ring({
      at: { x: at.x, y: at.y, h: 0 },
      color: tint.glow,
      life: 0.9,
      size: 30,
    });
    this.ring({
      at: { x: at.x, y: at.y, h: 0 },
      color: tint.main,
      life: 1.2,
      size: 10,
    });
    this.burst({
      kind: Bit.Spark,
      at,
      count: 30,
      speed: 260,
      life: 0.8,
      size: 2.5,
      color: tint.light,
      up: 260,
    });
    this.flash({ at, size: 120, color: tint.glow, life: 0.5 });
  }

  public spawn(at: Point, tint: Tint): void {
    this.ring({ at, color: tint.glow, life: 0.35, size: 3 });
  }

  public attack(attack: Attack, from: Point, to: Point, tint: Tint): void {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    switch (attack) {
      case Attack.Bite: {
        this.burst({
          kind: Bit.Drop,
          at: to,
          count: 3,
          speed: 90,
          life: 0.5,
          size: 2.5,
          color: tint.main,
          up: 90,
        });
        return;
      }
      case Attack.Glob: {
        this.fire({
          attack,
          from,
          to,
          tint,
          speed: SHOT.globSpeed,
          arc: SHOT.globArc + distance * SHOT.globArcPerDistance,
          volley: 0,
        });
        return;
      }
      case Attack.Bolt: {
        this.fire({
          attack,
          from,
          to,
          tint,
          speed: SHOT.boltSpeed,
          arc: 0,
          volley: 0,
        });
        this.fire({
          attack,
          from,
          to,
          tint,
          speed: SHOT.boltSpeed,
          arc: 0,
          volley: SHOT.volleyDelay,
        });
        return;
      }
      case Attack.Plasma: {
        this.fire({
          attack,
          from,
          to,
          tint,
          speed: SHOT.plasmaSpeed,
          arc: SHOT.plasmaArc,
          volley: 0,
        });
        return;
      }
      case Attack.Beam: {
        this.beam(from, to, tint, SHOT.beamWidth);
        return;
      }
    }
  }

  public tower(style: Style | null, from: Point, to: Point, tint: Tint): void {
    if (style === Style.Goo) {
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      this.fire({
        attack: Attack.Glob,
        from,
        to,
        tint,
        speed: SHOT.globSpeed,
        arc: distance * SHOT.globArcPerDistance,
        volley: 0,
      });
      return;
    }
    this.beam(from, to, tint, SHOT.towerBeamWidth);
  }

  public update(dt: number): void {
    for (const shot of this.shots) {
      shot.t += dt / shot.duration;
    }
    const landed = this.shots.filter((shot) => shot.t >= 1);
    this.shots = this.shots.filter((shot) => shot.t < 1);
    for (const shot of landed) {
      this.impact(shot);
    }
    const sparkDrag = PHYSICS.sparkDrag ** dt;
    const splats: {
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly color: string;
    }[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      switch (p.kind) {
        case Bit.Drop:
        case Bit.Shard:
        case Bit.Bolt: {
          p.vh -= PHYSICS.gravity * dt;
          p.h += p.vh * dt;
          if (p.h > 0) {
            break;
          }
          p.h = 0;
          if (
            p.kind === Bit.Drop &&
            p.splat !== null &&
            this.random.chance(PHYSICS.splatChance)
          ) {
            splats.push({
              x: p.x,
              y: p.y,
              r: p.size * PHYSICS.splatSize,
              color: p.splat,
            });
          }
          if (p.kind === Bit.Drop) {
            p.life = 0;
          } else {
            p.vh *= PHYSICS.bounce;
            p.vx *= PHYSICS.damp;
            p.vy *= PHYSICS.damp;
            p.vr *= PHYSICS.damp;
          }
          break;
        }
        case Bit.Smoke: {
          p.h += p.vh * dt;
          p.size += dt * PHYSICS.smokeGrow;
          break;
        }
        case Bit.Ring: {
          p.size += dt * PHYSICS.ringGrow;
          break;
        }
        case Bit.Spark: {
          p.h += p.vh * dt;
          p.vx *= sparkDrag;
          p.vy *= sparkDrag;
          break;
        }
        case Bit.Flash: {
          break;
        }
      }
    }
    for (const splat of splats) {
      this.decal({ goo: true, ...splat });
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > LIMIT.particles) {
      this.particles.splice(0, this.particles.length - LIMIT.particles);
    }
    for (const beam of this.beams) {
      beam.life -= dt;
    }
    this.beams = this.beams.filter((beam) => beam.life > 0);
    for (const decal of this.decals) {
      decal.fade -= dt / PHYSICS.fadeSeconds;
    }
    this.decals = this.decals.filter((decal) => decal.fade > 0);
  }

  public drawGround(painter: Painter): void {
    for (const decal of this.decals) {
      this.drawDecal(painter, decal);
    }
  }

  public drawShadows(painter: Painter): void {
    for (const shot of this.shots) {
      if (shot.t < 0) {
        continue;
      }
      const x = shot.from.x + (shot.to.x - shot.from.x) * shot.t;
      const y = (shot.from.y + (shot.to.y - shot.from.y) * shot.t) * DEPTH;
      painter.oval({ x, y, rx: 4, ry: 1.6, fill: "rgba(0,0,0,0.3)" });
    }
  }

  public drawAir(painter: Painter): void {
    const ctx = painter.ctx;
    for (const p of this.particles) {
      const fade = Math.min(1, (p.life / p.max) * PHYSICS.fadeBoost);
      const x = p.x;
      const y = p.y * DEPTH - p.h;
      switch (p.kind) {
        case Bit.Drop: {
          painter.oval({
            x,
            y,
            rx: p.size * F.dropRx,
            ry: p.size * F.dropRy,
            fill: p.color,
            alpha: fade,
          });
          painter.oval({
            x: x - p.size * F.glint,
            y: y - p.size * F.glintY,
            rx: p.size * F.glint,
            ry: p.size * F.glint,
            fill: "#fff3d0",
            alpha: fade,
          });
          break;
        }
        case Bit.Shard:
        case Bit.Bolt: {
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.scale(p.size, p.size);
          painter.shape(
            p.kind === Bit.Shard
              ? "M-1 0 L0 -0.6 L1 0 Z"
              : "M-1 -0.35 H1 V0.35 H-1 Z",
            p.color,
          );
          painter.shape(
            p.kind === Bit.Shard
              ? "M-0.6 0 H0.6 V0.25 H-0.6 Z"
              : "M-0.3 -0.6 H0.3 V0.6 H-0.3 Z",
            HULL.dark,
          );
          ctx.restore();
          break;
        }
        case Bit.Smoke: {
          painter.oval({
            x,
            y,
            rx: p.size,
            ry: p.size * F.smokeRy,
            fill: p.color,
            alpha: fade * F.smoke,
          });
          break;
        }
        case Bit.Spark:
        case Bit.Ring:
        case Bit.Flash: {
          break;
        }
      }
    }
    for (const shot of this.shots) {
      if (shot.attack === Attack.Glob && shot.t >= 0) {
        this.drawGlob(painter, shot);
      }
    }
  }

  public drawLight(painter: Painter): void {
    const ctx = painter.ctx;
    ctx.globalCompositeOperation = "lighter";
    for (const shot of this.shots) {
      if (shot.t < 0 || shot.attack === Attack.Glob) {
        continue;
      }
      const at = this.along(shot, shot.t);
      if (shot.attack === Attack.Bolt) {
        const ahead = this.along(shot, Math.min(1, shot.t + SHOT.trailStep));
        const dx = ahead.x - at.x;
        const dy = ahead.y - at.y;
        const length = Math.hypot(dx, dy) || 1;
        painter.line({
          ax: at.x,
          ay: at.y,
          bx: at.x - (dx / length) * SHOT.boltLength,
          by: at.y - (dy / length) * SHOT.boltLength,
          color: "#e8f6ff",
          width: 2,
        });
        painter.glow({
          x: at.x,
          y: at.y,
          r: 7,
          color: shot.tint.glow,
          alpha: 0.7,
        });
      } else {
        painter.glow({
          x: at.x,
          y: at.y,
          r: 16,
          color: shot.tint.glow,
          alpha: 0.9,
        });
        painter.glow({ x: at.x, y: at.y, r: 6, color: "#ffffff", alpha: 1 });
      }
    }
    for (const p of this.particles) {
      const fade = Math.min(1, (p.life / p.max) * PHYSICS.fadeBoost);
      const x = p.x;
      const y = p.y * DEPTH - p.h;
      if (p.kind === Bit.Spark) {
        painter.line({
          ax: x,
          ay: y,
          bx: x - p.vx * PHYSICS.sparkTail,
          by: y - p.vy * PHYSICS.sparkTail * DEPTH + p.vh * PHYSICS.sparkLift,
          color: alpha(p.color, fade),
          width: 1.6,
        });
      } else if (p.kind === Bit.Ring) {
        painter.outline({
          x,
          y,
          rx: p.size,
          ry: p.size * DEPTH,
          color: alpha(p.color, fade),
          width: 2,
        });
      } else if (p.kind === Bit.Flash) {
        painter.glow({ x, y, r: p.size, color: p.color, alpha: fade });
      }
    }
    ctx.lineCap = "round";
    for (const beam of this.beams) {
      const fade = beam.life / beam.max;
      const ax = beam.from.x;
      const ay = beam.from.y * DEPTH - beam.from.h;
      const bx = beam.to.x;
      const by = beam.to.y * DEPTH - beam.to.h;
      painter.line({
        ax,
        ay,
        bx,
        by,
        color: alpha(beam.tint.main, F.beamOuter * fade),
        width: beam.width * F.beamWide,
      });
      painter.line({
        ax,
        ay,
        bx,
        by,
        color: alpha(beam.tint.main, F.beamMid * fade),
        width: beam.width * F.beamMidWidth,
      });
      painter.line({
        ax,
        ay,
        bx,
        by,
        color: `rgba(255,255,255,${String(fade)})`,
        width: beam.width * F.beamCore,
      });
      painter.glow({
        x: bx,
        y: by,
        r: F.hitGlow * fade + F.hitGlowMin,
        color: SPARK_COLOR,
        alpha: fade,
      });
      painter.glow({ x: ax, y: ay, r: 10, color: beam.tint.glow, alpha: fade });
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private fire(o: {
    readonly attack: Attack;
    readonly from: Point;
    readonly to: Point;
    readonly tint: Tint;
    readonly speed: number;
    readonly arc: number;
    readonly volley: number;
  }): void {
    const distance = Math.hypot(o.to.x - o.from.x, o.to.y - o.from.y);
    const duration = Math.max(SHOT.minDuration, distance / o.speed);
    this.shots.push({
      attack: o.attack,
      from: o.from,
      to: o.to,
      arc: o.arc,
      duration,
      tint: o.tint,
      volley: o.volley,
      t: -o.volley / duration,
    });
  }

  private along(
    shot: Shot,
    t: number,
  ): { readonly x: number; readonly y: number } {
    const x = shot.from.x + (shot.to.x - shot.from.x) * t;
    const ground = (shot.from.y + (shot.to.y - shot.from.y) * t) * DEPTH;
    const lift =
      shot.from.h +
      (shot.to.h - shot.from.h) * t +
      shot.arc * SHOT.arcScale * t * (1 - t);
    return { x, y: ground - lift };
  }

  private drawGlob(painter: Painter, shot: Shot): void {
    const at = this.along(shot, shot.t);
    painter.oval({ x: at.x, y: at.y, rx: 4.5, ry: 4, fill: shot.tint.main });
    painter.oval({
      x: at.x - F.globGlintX,
      y: at.y - F.globGlintY,
      rx: 1.5,
      ry: 1.2,
      fill: "#fff3d0",
    });
    for (let index = 1; index <= SHOT.trail; index += 1) {
      const trail = this.along(
        shot,
        Math.max(0, shot.t - index * SHOT.trailStep),
      );
      const size = SHOT.trail - index * F.trailShrink;
      painter.oval({
        x: trail.x,
        y: trail.y,
        rx: size,
        ry: size,
        fill: shot.tint.light,
        alpha: F.trailAlpha - index * F.trailFade,
      });
    }
  }

  private impact(shot: Shot): void {
    const at = shot.to;
    switch (shot.attack) {
      case Attack.Glob: {
        this.burst({
          kind: Bit.Drop,
          at,
          count: 9,
          speed: 130,
          life: 0.6,
          size: 3,
          color: shot.tint.light,
          up: 130,
        });
        this.decal({
          goo: true,
          x: at.x,
          y: at.y,
          r: 4,
          color: shot.tint.dark,
        });
        return;
      }
      case Attack.Bolt: {
        this.burst({
          kind: Bit.Spark,
          at,
          count: 4,
          speed: 200,
          life: 0.2,
          size: 1.5,
          color: shot.tint.glow,
          up: 40,
        });
        return;
      }
      case Attack.Plasma: {
        this.ring({
          at: { x: at.x, y: at.y, h: 0 },
          color: shot.tint.glow,
          life: 0.42,
          size: 5,
        });
        this.flash({ at, size: 32, color: TECH_FLASH, life: 0.22 });
        this.burst({
          kind: Bit.Spark,
          at,
          count: 10,
          speed: 260,
          life: 0.3,
          size: 2,
          color: shot.tint.glow,
          up: 80,
        });
        this.decal({ goo: false, x: at.x, y: at.y, r: 12, color: "#0a0806" });
        return;
      }
      case Attack.Bite:
      case Attack.Beam: {
        return;
      }
    }
  }

  private beam(from: Point, to: Point, tint: Tint, width: number): void {
    this.beams.push({
      from,
      to,
      life: SHOT.beamLife,
      max: SHOT.beamLife,
      width,
      tint,
    });
    this.burst({
      kind: Bit.Spark,
      at: to,
      count: 8,
      speed: 270,
      life: 0.3,
      size: 2,
      color: SPARK_COLOR,
      up: 70,
    });
    this.ring({
      at: { x: to.x, y: to.y, h: 0 },
      color: tint.glow,
      life: 0.3,
      size: 3,
    });
    this.flash({ at: to, size: 24, color: TECH_FLASH, life: 0.16 });
    this.decal({ goo: false, x: to.x, y: to.y, r: 5, color: "#0a0806" });
  }

  private burst(o: Burst): void {
    for (let index = 0; index < o.count; index += 1) {
      const angle = this.random.range(0, Math.PI + Math.PI);
      const speed = this.random.range(o.speed * PHYSICS.low, o.speed);
      const life = this.random.range(o.life * PHYSICS.lowLife, o.life);
      this.particles.push({
        kind: o.kind,
        x: o.at.x,
        y: o.at.y,
        h: o.at.h,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * PHYSICS.spread,
        vh: this.random.range(o.up * PHYSICS.low, o.up),
        life,
        max: life,
        size: this.random.range(o.size * PHYSICS.lowSize, o.size),
        color: o.color,
        rot: this.random.range(0, Math.PI + Math.PI),
        vr: this.random.range(-PHYSICS.spinRange, PHYSICS.spinRange),
        splat: o.splat ?? null,
      });
    }
  }

  private flash(o: {
    readonly at: Point;
    readonly size: number;
    readonly color: string;
    readonly life: number;
  }): void {
    this.single(Bit.Flash, o.at, o);
  }

  private ring(o: {
    readonly at: Point;
    readonly size: number;
    readonly color: string;
    readonly life: number;
  }): void {
    this.single(Bit.Ring, { x: o.at.x, y: o.at.y, h: 0 }, o);
  }

  private single(
    kind: Bit,
    at: Point,
    o: { readonly size: number; readonly color: string; readonly life: number },
  ): void {
    this.particles.push({
      kind,
      x: at.x,
      y: at.y,
      h: at.h,
      vx: 0,
      vy: 0,
      vh: 0,
      life: o.life,
      max: o.life,
      size: o.size,
      color: o.color,
      rot: 0,
      vr: 0,
      splat: null,
    });
  }

  private decal(o: {
    readonly goo: boolean;
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly color: string;
  }): void {
    this.decals.push({
      ...o,
      seed: this.random.range(0, LIMIT.decals),
      fade: 1,
    });
    if (this.decals.length > LIMIT.decals) {
      this.decals.shift();
    }
  }

  private drawDecal(painter: Painter, decal: Decal): void {
    const x = decal.x;
    const y = decal.y * DEPTH;
    const fade = Math.min(1, decal.fade * (1 + 1));
    if (!decal.goo) {
      const ctx = painter.ctx;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, decal.r);
      gradient.addColorStop(0, `rgba(10,8,6,${String(F.scorchAlpha * fade)})`);
      gradient.addColorStop(1, "rgba(10,8,6,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(x, y, decal.r, decal.r * DEPTH, 0, 0, Math.PI + Math.PI);
      ctx.fill();
      return;
    }
    const opacity = fade * F.gooAlpha;
    painter.oval({
      x,
      y,
      rx: decal.r,
      ry: decal.r * DEPTH * DECAL.depth,
      fill: decal.color,
      alpha: opacity,
    });
    for (let index = 0; index < DECAL.satellites; index += 1) {
      const angle = decal.seed + index * DECAL.step;
      const reach =
        decal.r *
        (DECAL.reach +
          DECAL.wobble * Math.sin(decal.seed * F.seedSpin + index));
      painter.oval({
        x: x + Math.cos(angle) * reach,
        y: y + Math.sin(angle) * reach * DEPTH,
        rx:
          decal.r *
          (DECAL.size + DECAL.sizeSwing * Math.sin(index + decal.seed)),
        ry: decal.r * DEPTH * DECAL.satelliteDepth,
        fill: decal.color,
        alpha: opacity,
      });
    }
  }
}
