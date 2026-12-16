import { Kind, STATS, Style } from "#/src/games/gears-and-goo/game/rules.ts";
import {
  HULL,
  alpha,
  type Tint,
} from "#/src/games/gears-and-goo/view/palette.ts";

export interface Pose {
  readonly kind: Kind;
  readonly face: number;
  readonly moving: boolean;
  readonly phase: number;
  readonly attack: number;
  readonly charge: number;
  readonly shield: number;
  readonly shieldHit: number;
  readonly hit: number;
  readonly tint: Tint;
}

export interface Site {
  readonly style: Style | null;
  readonly tower: boolean;
  readonly large: boolean;
  readonly core: boolean;
  readonly tint: Tint;
  readonly neutral: boolean;
}

interface Oval {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly fill: string;
  readonly alpha?: number;
}

interface Glow {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly color: string;
  readonly alpha: number;
}

interface Outline {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly color: string;
  readonly width: number;
  readonly start?: number;
  readonly end?: number;
}

interface Line {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly color: string;
  readonly width: number;
}

interface Legs {
  readonly count: number;
  readonly span: number;
  readonly height: number;
  readonly phase: number;
  readonly length: number;
  readonly width: number;
  readonly color: string;
  readonly near: boolean;
}

interface Curve {
  readonly ax: number;
  readonly ay: number;
  readonly cx: number;
  readonly cy: number;
  readonly bx: number;
  readonly by: number;
  readonly color: string;
  readonly width: number;
}

const TAU = Math.PI + Math.PI;
const HALF = 0.5;
const DESIGN_RADIUS = 10;
const ATTACK_TIME = 0.3;
const CHARGE_TIME = 0.45;
const MIN_RADIUS = 0.1;

const LEG = {
  lift: 0.25,
  reach: 0.35,
  shift: 0.15,
  knee: 0.18,
  rise: 0.12,
  foot: 0.22,
  bend: 0.45,
} as const;

const SKITTER = {
  height: 6,
  bob: 1.2,
  stride: 2.2,
  jaw: 30,
  jawRest: 0.15,
  jawBase: 0.4,
  jawOpen: 4,
  jawTop: -2.5,
  jawLow: 3.5,
  drip: 0.7,
  dripFall: 0.8,
  dripTop: 5.5,
} as const;
const SPITTER = {
  height: 6.5,
  bob: 1,
  stride: 1.8,
  pulse: 0.18,
  breathe: 0.04,
  breatheSpeed: 3,
  spin: 1.5,
  spinStep: 2.1,
  wobble: 1.3,
  lights: 3,
  orbitX: 4.5,
  orbitY: 3.5,
  sacX: -4.5,
  sacY: -4,
} as const;
const CRUSHER = {
  height: 5.5,
  bob: 1.4,
  stride: 1.4,
  lunge: 3,
  plates: 3,
  plateStep: 5,
  plateStart: -6.5,
  plateFrom: 1.1,
  plateTo: 1.9,
  rimFrom: 1.15,
  rimTo: 1.75,
  drips: 2,
  dripSpeed: 2,
  dripLength: 2,
  dripSwing: 1.2,
  dripStep: 8,
  dripStart: -6,
  dripTop: 7,
  dropOffset: 0.2,
} as const;
const GLIDER = {
  bob: 2,
  bobSpeed: 4,
  tilt: 0.05,
  flame: 10,
  flicker: 7,
  flickerSpeed: 49,
  tail: -16,
  nozzle: -15,
  flare: 3,
  flameMid: 0.3,
} as const;
const LANCER = {
  bob: 3,
  bobSpeed: 3,
  spin: 2,
  spinCharge: 8,
  dash: 10,
  sparks: 5,
  sparkStep: 1.26,
  sparkSpeed: 5,
  reach: 26,
  sparkLength: 6,
  gather: 8,
  flat: 0.6,
  aura: 14,
  auraAlpha: 0.45,
  ringRx: 16,
  ringRy: 5,
} as const;
const WALKER = {
  stride: 1.3,
  recoil: 3,
  lift: 5,
  step: 8,
  bob: 1.5,
  body: -24,
  hip: 3,
  knee: 7,
  kneeY: -12,
  rest: 3,
  farY: -3,
  nearY: 2,
  footW: 10,
  footH: 3,
  shieldRx: 27,
  shieldRy: 26,
  shieldY: -10,
  shieldX: 2,
  shieldBase: 0.12,
  shieldFlash: 1.6,
  shieldEdge: 0.1,
  shieldMax: 0.9,
  shieldFill: 0.3,
} as const;
const BASE = {
  pulse: 3,
  crystalSpeed: 2,
  crystalBob: 3,
  crystalGlow: 30,
  beacon: 4,
  cells: 4,
  cellSwell: 0.12,
  cellStart: -40,
  cellStep: 26,
  cellY: -30,
  cellSwing: 12,
  cellRx: 9,
  cellRy: 7,
  cellGlow: 18,
  mouthGlow: 0.5,
  mouthSwing: 0.2,
  large: 0.95,
  small: 0.75,
} as const;
const DOME = {
  offsetX: 0.35,
  offsetY: 0.5,
  reach: 1.15,
  mid: 0.45,
  ink: 0.45,
  inkWidth: 0.7,
  spots: 3,
  spotTurn: 2.2,
  spotReach: 0.45,
  spotLift: 0.15,
  spotSize: 0.13,
  spotAlpha: 0.55,
} as const;
const NAV = {
  speed: 3,
  duty: 0.6,
  glow: 6,
  seam: 0.35,
  seamWidth: 0.6,
} as const;
const SHADOW = {
  ring: 0.45,
  ringWidth: 1.4,
  hoverRx: 0.9,
  hoverRy: 0.32,
  walker: 0.9,
  ground: 1.25,
  groundRy: 0.42,
} as const;
const COLOR = {
  sac: "rgba(255,205,120,0.9)",
  drip: "rgba(255,210,140,0.55)",
  cell: "rgba(255,200,110,0.9)",
  bulb: "rgba(255,243,176,0.9)",
  shield: "#8fd0ff",
  shieldFill: "#4fa8ff",
  spark: "#c8ebff",
} as const;

export class Painter {
  public time = 0;

  public constructor(public readonly ctx: CanvasRenderingContext2D) {}

  public oval(o: Oval): void {
    const ctx = this.ctx;
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath();
    ctx.ellipse(
      o.x,
      o.y,
      Math.max(MIN_RADIUS, o.rx),
      Math.max(MIN_RADIUS, o.ry),
      0,
      0,
      TAU,
    );
    ctx.fillStyle = o.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  public glow(o: Glow): void {
    const ctx = this.ctx;
    const gradient = ctx.createRadialGradient(
      o.x,
      o.y,
      0,
      o.x,
      o.y,
      Math.max(MIN_RADIUS, o.r),
    );
    gradient.addColorStop(0, o.color);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(o.x, o.y, Math.max(MIN_RADIUS, o.r), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  public light(o: Glow): void {
    this.ctx.globalCompositeOperation = "lighter";
    this.glow(o);
    this.ctx.globalCompositeOperation = "source-over";
  }

  public shape(svg: string, fill: string): void {
    this.ctx.fillStyle = fill;
    this.ctx.fill(new Path2D(svg));
  }

  public curve(o: Curve): void {
    const ctx = this.ctx;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = o.width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(o.ax, o.ay);
    ctx.quadraticCurveTo(o.cx, o.cy, o.bx, o.by);
    ctx.stroke();
  }

  public legs(o: Legs): void {
    const ctx = this.ctx;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = o.width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let index = 0; index < o.count; index += 1) {
      const x = -o.span / (1 + 1) + (index * o.span) / (o.count - 1);
      const phase =
        o.phase +
        (index % (1 + 1) === 0 ? 0 : Math.PI) +
        (o.near ? Math.PI : 0);
      const lift = Math.max(0, Math.sin(phase)) * o.length * LEG.lift;
      const footX =
        x + Math.cos(phase) * o.length * LEG.reach + o.length * LEG.shift;
      const footY =
        (o.near ? o.length * LEG.foot : -o.length * LEG.foot) - lift;
      const kneeY = o.near
        ? -o.height * LEG.bend
        : -o.height - o.length * LEG.rise;
      ctx.beginPath();
      ctx.moveTo(x, -o.height);
      ctx.lineTo((x + footX) / (1 + 1) + o.length * LEG.knee, kneeY);
      ctx.lineTo(footX, footY);
      ctx.stroke();
    }
  }

  public dome(o: Omit<Oval, "fill"> & { readonly tint: Tint }): void {
    const ctx = this.ctx;
    const gradient = ctx.createRadialGradient(
      o.x - o.rx * DOME.offsetX,
      o.y - o.ry * DOME.offsetY,
      0,
      o.x,
      o.y,
      Math.max(o.rx, o.ry) * DOME.reach,
    );
    gradient.addColorStop(0, o.tint.light);
    gradient.addColorStop(DOME.mid, o.tint.main);
    gradient.addColorStop(1, o.tint.deep);
    ctx.beginPath();
    ctx.ellipse(
      o.x,
      o.y,
      Math.max(MIN_RADIUS, o.rx),
      Math.max(MIN_RADIUS, o.ry),
      0,
      0,
      TAU,
    );
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = alpha("#000000", DOME.ink);
    ctx.lineWidth = DOME.inkWidth;
    ctx.stroke();
  }

  private spots(o: {
    readonly x: number;
    readonly y: number;
    readonly rx: number;
    readonly ry: number;
    readonly tint: Tint;
    readonly seed: number;
  }): void {
    for (let index = 0; index < DOME.spots; index += 1) {
      const angle = o.seed + index * DOME.spotTurn;
      this.oval({
        x: o.x + Math.cos(angle) * o.rx * DOME.spotReach,
        y: o.y + Math.sin(angle) * o.ry * DOME.spotReach - o.ry * DOME.spotLift,
        rx: o.rx * DOME.spotSize,
        ry: o.ry * DOME.spotSize,
        fill: o.tint.light,
        alpha: DOME.spotAlpha,
      });
    }
  }

  private nav(o: {
    readonly x: number;
    readonly y: number;
    readonly tint: Tint;
    readonly phase: number;
  }): void {
    const on = Math.sin(this.time * NAV.speed + o.phase) > NAV.duty;
    this.oval({
      x: o.x,
      y: o.y,
      rx: 1.2,
      ry: 1.2,
      fill: on ? "#ffffff" : o.tint.dark,
    });
    if (on) {
      this.light({ x: o.x, y: o.y, r: NAV.glow, color: o.tint.glow, alpha: 1 });
    }
  }

  private seams(path: string): void {
    const ctx = this.ctx;
    ctx.strokeStyle = alpha("#000000", NAV.seam);
    ctx.lineWidth = NAV.seamWidth;
    ctx.stroke(new Path2D(path));
  }

  public sheen(o: Omit<Oval, "fill">): void {
    this.oval({ ...o, fill: "#fff6e0", alpha: 0.55 });
  }

  public outline(o: Outline): void {
    const ctx = this.ctx;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = o.width;
    ctx.beginPath();
    ctx.ellipse(o.x, o.y, o.rx, o.ry, 0, o.start ?? 0, o.end ?? TAU);
    ctx.stroke();
  }

  public line(o: Line): void {
    const ctx = this.ctx;
    ctx.strokeStyle = o.color;
    ctx.lineWidth = o.width;
    ctx.beginPath();
    ctx.moveTo(o.ax, o.ay);
    ctx.lineTo(o.bx, o.by);
    ctx.stroke();
  }

  public shadow(kind: Kind, tint: Tint): void {
    const stats = STATS[kind];
    this.outline({
      x: 0,
      y: 0,
      rx: stats.radius * SHADOW.ground,
      ry: stats.radius * SHADOW.ground * SHADOW.groundRy,
      color: alpha(tint.main, SHADOW.ring),
      width: SHADOW.ringWidth,
    });
    if (stats.hover > 0) {
      this.light({
        x: 0,
        y: 0,
        r: stats.radius + stats.radius,
        color: HULL.mid,
        alpha: 0.22,
      });
      this.oval({
        x: 0,
        y: 0,
        rx: stats.radius * SHADOW.hoverRx,
        ry: stats.radius * SHADOW.hoverRy,
        fill: "rgba(0,0,0,0.25)",
      });
      return;
    }
    const wide = kind === Kind.Walker ? SHADOW.walker : SHADOW.ground;
    this.oval({
      x: 0,
      y: 0,
      rx: stats.radius * wide,
      ry: stats.radius * SHADOW.groundRy,
      fill: "rgba(0,0,0,0.35)",
    });
  }

  public unit(pose: Pose): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(pose.face, 1);
    if (pose.hit > 0) {
      ctx.filter = "brightness(2.2)";
    }
    const stats = STATS[pose.kind];
    if (stats.style === Style.Goo) {
      const scale = stats.radius / DESIGN_RADIUS;
      ctx.scale(scale, scale);
    }
    switch (pose.kind) {
      case Kind.Skitter:
      case Kind.Gooling: {
        this.skitter(pose);
        break;
      }
      case Kind.Spitter: {
        this.spitter(pose);
        break;
      }
      case Kind.Crusher: {
        this.crusher(pose);
        break;
      }
      case Kind.Glider: {
        this.glider(pose);
        break;
      }
      case Kind.Lancer: {
        this.lancer(pose);
        break;
      }
      case Kind.Walker: {
        this.walker(pose);
        break;
      }
    }
    ctx.restore();
  }

  public base(site: Site): void {
    const ctx = this.ctx;
    ctx.save();
    const size = site.large ? BASE.large : BASE.small;
    ctx.scale(size, size);
    if (site.style === Style.Goo) {
      this.hive(site);
    } else if (site.style === Style.Gears) {
      this.outpost(site);
    } else {
      this.plain(site);
    }
    if (site.core) {
      this.crystal({ x: 0, y: -60, color: "#ffd27a" });
    }
    if (site.tower) {
      this.tower(site);
    }
    ctx.restore();
  }

  private bob(pose: Pose, amount: number, speed: number): number {
    return pose.moving ? Math.abs(Math.sin(pose.phase * speed)) * amount : 0;
  }

  private skitter(pose: Pose): void {
    const c = pose.tint;
    const h = SKITTER.height + this.bob(pose, SKITTER.bob, 1 + 1);
    const phase = pose.phase * SKITTER.stride;
    this.legs({
      count: 3,
      span: 12,
      height: h - 1,
      phase,
      length: 11,
      width: 1.6,
      color: c.deep,
      near: false,
    });
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(0, -h);
    this.dome({ x: -2.5, y: 0, rx: 10, ry: 6.2, tint: c });
    this.oval({ x: -2.5, y: 2.2, rx: 9.2, ry: 3.6, fill: c.deep, alpha: 0.35 });
    this.spots({ x: -2.5, y: 0, rx: 10, ry: 6.2, tint: c, seed: 1 });
    this.curve({
      ax: 4.5,
      ay: -2.8,
      cx: -3,
      cy: -4,
      bx: -11.5,
      by: -0.5,
      color: c.deep,
      width: 1,
    });
    this.curve({
      ax: 1,
      ay: -5.8,
      cx: -4,
      cy: -1.5,
      bx: -3,
      by: 5,
      color: c.deep,
      width: 1,
    });
    this.oval({ x: 7.8, y: 0.5, rx: 4.2, ry: 3.5, fill: c.dark });
    const open =
      pose.attack > 0
        ? Math.sin(pose.attack * SKITTER.jaw) * SKITTER.jawBase +
          SKITTER.jawBase
        : SKITTER.jawRest;
    const spread = open * SKITTER.jawOpen;
    this.curve({
      ax: 10.5,
      ay: -1,
      cx: 15,
      cy: SKITTER.jawTop - spread,
      bx: 14.5,
      by: 0.5,
      color: "#e8d2b0",
      width: 1.2,
    });
    this.curve({
      ax: 10.5,
      ay: 2,
      cx: 15,
      cy: SKITTER.jawLow + spread,
      bx: 14,
      by: 1.2,
      color: "#e8d2b0",
      width: 1.2,
    });
    this.oval({ x: 9, y: -1.2, rx: 1.7, ry: 1.4, fill: "#2a0a00" });
    this.oval({ x: 9.4, y: -1.7, rx: 0.6, ry: 0.5, fill: "#ffffff" });
    this.sheen({ x: -4.5, y: -3.8, rx: 4.2, ry: 1.3 });
    const drip = (pose.phase * SKITTER.drip) % 1;
    this.oval({
      x: -5.5,
      y: SKITTER.dripTop + drip * h * SKITTER.dripFall,
      rx: 1.2,
      ry: 1.8,
      fill: c.light,
      alpha: 1 - drip,
    });
    ctx.restore();
    this.legs({
      count: 3,
      span: 12,
      height: h - 1,
      phase,
      length: 11,
      width: 1.8,
      color: c.dark,
      near: true,
    });
  }

  private spitter(pose: Pose): void {
    const c = pose.tint;
    const ctx = this.ctx;
    const h = SPITTER.height + this.bob(pose, SPITTER.bob, 1 + 1);
    const phase = pose.phase * SPITTER.stride;
    const pulse =
      pose.attack > 0
        ? -Math.sin((pose.attack / ATTACK_TIME) * Math.PI) * SPITTER.pulse
        : Math.sin(this.time * SPITTER.breatheSpeed + pose.phase) *
          SPITTER.breathe;
    this.legs({
      count: 3,
      span: 11,
      height: h - 1,
      phase,
      length: 10.5,
      width: 1.6,
      color: c.deep,
      near: false,
    });
    ctx.save();
    ctx.translate(0, -h);
    this.dome({ x: 3.5, y: 0, rx: 6, ry: 4.8, tint: c });
    ctx.save();
    ctx.translate(SPITTER.sacX, SPITTER.sacY);
    ctx.scale(1 + pulse, 1 + pulse);
    this.oval({ x: 0, y: 0, rx: 10.5, ry: 9, fill: COLOR.sac });
    this.outline({ x: 0, y: 0, rx: 10.5, ry: 9, color: c.dark, width: 1 });
    for (let index = 0; index < SPITTER.lights; index += 1) {
      const angle =
        this.time * SPITTER.spin + index * SPITTER.spinStep + pose.phase;
      this.glow({
        x: Math.cos(angle) * SPITTER.orbitX,
        y: Math.sin(angle * SPITTER.wobble) * SPITTER.orbitY,
        r: 3.5,
        color: "#fff3b0",
        alpha: 0.9,
      });
    }
    this.sheen({ x: -4, y: -5, rx: 4, ry: 1.4 });
    ctx.restore();
    this.oval({ x: 10, y: -3, rx: 3.8, ry: 3.3, fill: c.dark });
    this.oval({ x: 13.2, y: -3.8, rx: 1.6, ry: 1.3, fill: c.deep });
    this.oval({ x: 13.2, y: -3.8, rx: 0.8, ry: 0.7, fill: "#ffd27a" });
    this.oval({ x: 10.8, y: -4.5, rx: 1.3, ry: 1.1, fill: "#2a0a00" });
    this.oval({ x: 11, y: -5, rx: 0.5, ry: 0.4, fill: "#ffffff" });
    ctx.restore();
    this.legs({
      count: 3,
      span: 11,
      height: h - 1,
      phase,
      length: 10.5,
      width: 1.8,
      color: c.dark,
      near: true,
    });
  }

  private crusher(pose: Pose): void {
    const c = pose.tint;
    const ctx = this.ctx;
    const h = CRUSHER.height + this.bob(pose, CRUSHER.bob, CRUSHER.stride);
    const phase = pose.phase * CRUSHER.stride;
    const lunge =
      pose.attack > 0
        ? Math.sin((pose.attack / ATTACK_TIME) * Math.PI) * CRUSHER.lunge
        : 0;
    ctx.save();
    ctx.translate(lunge, 0);
    this.legs({
      count: 3,
      span: 14,
      height: h - 1,
      phase,
      length: 10,
      width: 2,
      color: c.deep,
      near: false,
    });
    ctx.save();
    ctx.translate(0, -h);
    this.dome({ x: -1, y: 0, rx: 11.5, ry: 8, tint: c });
    this.spots({ x: -1, y: 0, rx: 11.5, ry: 8, tint: c, seed: 2 });
    this.oval({ x: -1, y: 3, rx: 10.8, ry: 4.5, fill: c.deep, alpha: 0.4 });
    for (let index = 0; index < CRUSHER.plates; index += 1) {
      this.outline({
        x: CRUSHER.plateStart + index * CRUSHER.plateStep,
        y: -0.5,
        rx: 2.2,
        ry: 7.2,
        color: c.dark,
        width: 1.2,
        start: Math.PI * CRUSHER.plateFrom,
        end: Math.PI * CRUSHER.plateTo,
      });
    }
    this.outline({
      x: -1,
      y: 0,
      rx: 10.8,
      ry: 7.4,
      color: c.light,
      width: 0.6,
      start: Math.PI * CRUSHER.rimFrom,
      end: Math.PI * CRUSHER.rimTo,
    });
    this.oval({ x: 9, y: 1.2, rx: 4.8, ry: 4, fill: c.dark });
    this.shape("M10.5 -1.5 Q15.5 -3 17 -8.5 Q14.5 -2 11.5 1.5 Z", "#ead6b4");
    this.oval({ x: 11, y: -0.2, rx: 1.2, ry: 1, fill: "#2a0a00" });
    this.oval({ x: 8.2, y: -0.8, rx: 1, ry: 0.9, fill: "#2a0a00" });
    this.sheen({ x: -5, y: -5.5, rx: 5.5, ry: 1.4 });
    for (let index = 0; index < CRUSHER.drips; index += 1) {
      const x = CRUSHER.dripStart + index * CRUSHER.dripStep;
      const length =
        CRUSHER.dripLength +
        Math.sin(this.time * CRUSHER.dripSpeed + index + index + pose.phase) *
          CRUSHER.dripSwing;
      this.line({
        ax: x,
        ay: CRUSHER.dripTop,
        bx: x,
        by: CRUSHER.dripTop + length,
        color: COLOR.drip,
        width: 0.6,
      });
      this.oval({
        x,
        y: CRUSHER.dripTop + CRUSHER.dropOffset + length,
        rx: 1,
        ry: 1.25,
        fill: c.light,
      });
    }
    ctx.restore();
    this.legs({
      count: 3,
      span: 14,
      height: h - 1,
      phase,
      length: 10,
      width: 2.4,
      color: c.dark,
      near: true,
    });
    ctx.restore();
  }

  private glider(pose: Pose): void {
    const c = pose.tint;
    const ctx = this.ctx;
    const hover =
      STATS[Kind.Glider].hover +
      Math.sin(this.time * GLIDER.bobSpeed + pose.phase) * GLIDER.bob;
    ctx.save();
    ctx.translate(0, -hover);
    ctx.rotate(pose.moving ? GLIDER.tilt : 0);
    const flame =
      GLIDER.flame +
      Math.abs(Math.sin(this.time * GLIDER.flickerSpeed + pose.phase)) *
        GLIDER.flicker;
    ctx.globalCompositeOperation = "lighter";
    const gradient = ctx.createLinearGradient(
      GLIDER.tail,
      0,
      GLIDER.tail - flame,
      0,
    );
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(GLIDER.flameMid, c.glow);
    gradient.addColorStop(1, alpha(c.main, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(GLIDER.nozzle, -GLIDER.flare);
    ctx.lineTo(GLIDER.tail - flame, 0);
    ctx.lineTo(GLIDER.nozzle, GLIDER.flare);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    this.shape("M20 1 L4 6 L-14 5 L-16 0 Z", HULL.dark);
    this.shape("M20 1 L3 -7 L-14 -5 L-16 0 Z", HULL.bright);
    this.shape("M14 0 L1 -5 L-11 -3.6 L-9 0 Z", c.main);
    this.shape("M-8 -5 L-15 -12 L-12 -4 Z M0 4 L-4 9 L-8 4.5 Z", HULL.mid);
    this.oval({ x: 5, y: -4.5, rx: 5, ry: 2.2, fill: "#bfe8ff" });
    this.light({ x: 5, y: -4.5, r: 7, color: c.glow, alpha: 0.6 });
    this.shape("M17 -1 H20 V0.2 H17 Z M17 2 H20 V3.2 H17 Z", "#ffffff");
    this.seams("M-2 -6 L-4 5 M-10 -4.5 L-11 4.8 M8 -3.5 L8 3");
    this.nav({ x: -14, y: -11, tint: c, phase: pose.phase });
    if (pose.attack > ATTACK_TIME * HALF) {
      this.light({ x: 21, y: 1, r: 8, color: "#e8f6ff", alpha: 1 });
    }
    ctx.restore();
  }

  private lancer(pose: Pose): void {
    const c = pose.tint;
    const ctx = this.ctx;
    const hover =
      STATS[Kind.Lancer].hover +
      Math.sin(this.time * LANCER.bobSpeed + pose.phase) * LANCER.bob;
    const charge = pose.charge;
    const spin =
      this.time * (LANCER.spin + charge * LANCER.spinCharge) + pose.phase;
    ctx.save();
    ctx.translate(0, -hover);
    this.ring(Math.PI, c, spin);
    this.shape("M-3 4 L0 13 L3 4 Z", HULL.dark);
    this.shape("M-17 -4 H-11 V4 H-17 Z M11 -4 H17 V4 H11 Z", HULL.bright);
    this.shape("M-17 -1 H-11 V1 H-17 Z M11 -1 H17 V1 H11 Z", c.main);
    this.oval({ x: 0, y: 0, rx: 7, ry: 7, fill: c.main });
    this.oval({ x: -0.8, y: -0.8, rx: 5, ry: 5, fill: c.glow });
    this.oval({ x: -2, y: -2, rx: 2.2, ry: 2.2, fill: "#ffffff" });
    this.light({
      x: 0,
      y: 0,
      r: LANCER.aura + charge * LANCER.aura,
      color: c.glow,
      alpha: LANCER.auraAlpha + charge * HALF,
    });
    if (charge > 0) {
      ctx.globalCompositeOperation = "lighter";
      const color = alpha(COLOR.spark, charge);
      for (let index = 0; index < LANCER.sparks; index += 1) {
        const angle = index * LANCER.sparkStep + this.time * LANCER.sparkSpeed;
        const reach = LANCER.reach * (1 - charge) + LANCER.gather;
        const inner = reach - LANCER.sparkLength;
        this.line({
          ax: Math.cos(angle) * reach,
          ay: Math.sin(angle) * reach * LANCER.flat,
          bx: Math.cos(angle) * inner,
          by: Math.sin(angle) * inner * LANCER.flat,
          color,
          width: 1,
        });
      }
      ctx.globalCompositeOperation = "source-over";
    }
    this.ring(0, c, spin);
    ctx.restore();
  }

  private ring(start: number, c: Tint, spin: number): void {
    const ctx = this.ctx;
    const end = start + Math.PI;
    this.outline({
      x: 0,
      y: 0,
      rx: LANCER.ringRx,
      ry: LANCER.ringRy,
      color: HULL.mid,
      width: 3,
      start,
      end,
    });
    ctx.setLineDash(DASH);
    ctx.lineDashOffset = -spin * LANCER.dash;
    this.outline({
      x: 0,
      y: 0,
      rx: LANCER.ringRx,
      ry: LANCER.ringRy,
      color: c.glow,
      width: 1.5,
      start,
      end,
    });
    ctx.setLineDash([]);
  }

  private walker(pose: Pose): void {
    const c = pose.tint;
    const ctx = this.ctx;
    const phase = pose.phase * WALKER.stride;
    const recoil =
      pose.attack > 0
        ? -Math.sin((pose.attack / ATTACK_TIME) * Math.PI) * WALKER.recoil
        : 0;
    ctx.save();
    ctx.translate(recoil, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      const color = side < 0 ? HULL.dark : HULL.mid;
      const dy = side < 0 ? WALKER.farY : WALKER.nearY;
      const stepPhase = phase + (side < 0 ? Math.PI : 0);
      const lift = pose.moving
        ? Math.max(0, Math.sin(stepPhase)) * WALKER.lift
        : 0;
      const footX =
        side +
        side +
        (pose.moving ? Math.cos(stepPhase) * WALKER.step : side * WALKER.rest);
      const hip = side * WALKER.hip;
      ctx.strokeStyle = color;
      ctx.lineWidth = WALKER.lift;
      ctx.beginPath();
      ctx.moveTo(hip, WALKER.body + dy);
      ctx.lineTo(
        (hip + footX) / (1 + 1) + WALKER.knee,
        WALKER.kneeY + dy - lift * HALF,
      );
      ctx.lineTo(footX, dy - lift);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(
        footX - WALKER.footW * HALF,
        dy - lift - WALKER.footH * HALF,
        WALKER.footW,
        WALKER.footH,
      );
    }
    const body = WALKER.body - Math.abs(Math.sin(phase)) * WALKER.bob;
    ctx.translate(0, body);
    this.shape("M-14 -16 H14 V0 H-14 Z", HULL.mid);
    this.shape("M-14 -16 L14 -16 L18 -22 L-10 -22 Z", HULL.bright);
    this.shape("M14 -16 L18 -22 L18 -6 L14 0 Z", HULL.dark);
    this.shape("M-12 -14 H-1 V-2 H-12 Z", c.main);
    this.shape("M1 -13 H13 V-8 H1 Z", HULL.deep);
    this.shape("M2 -12 H12 V-9.5 H2 Z", c.glow);
    this.light({ x: 7, y: -11, r: 9, color: c.glow, alpha: 0.5 });
    this.shape("M-2 -26 L24 -27 L24 -21 L-2 -20 Z", HULL.deep);
    this.shape("M-2 -26 L22 -27 L22 -25 L-2 -24 Z", HULL.mid);
    this.shape("M-6 -27 H2 V-21 H-6 Z", c.main);
    this.seams("M-14 -8 H-12 M-1 -8 H14 M0 -16 V0 M8 -16 V-13");
    this.line({
      ax: -10,
      ay: -22,
      bx: -12,
      by: -32,
      color: HULL.dark,
      width: 1,
    });
    this.nav({ x: -12, y: -33, tint: c, phase: pose.phase });
    if (pose.attack > ATTACK_TIME * HALF) {
      this.light({ x: 26, y: -24, r: 14, color: "#dff3ff", alpha: 1 });
    }
    if (pose.shield > 0) {
      this.bubble(pose.shieldHit);
    }
    ctx.restore();
  }

  private bubble(flash: number): void {
    const ctx = this.ctx;
    const strength = WALKER.shieldBase + flash * WALKER.shieldFlash;
    ctx.globalCompositeOperation = "lighter";
    this.oval({
      x: WALKER.shieldX,
      y: WALKER.shieldY,
      rx: WALKER.shieldRx,
      ry: WALKER.shieldRy,
      fill: alpha(COLOR.shieldFill, strength * WALKER.shieldFill),
    });
    this.outline({
      x: WALKER.shieldX,
      y: WALKER.shieldY,
      rx: WALKER.shieldRx,
      ry: WALKER.shieldRy,
      color: alpha(
        COLOR.shield,
        Math.min(WALKER.shieldMax, strength + WALKER.shieldEdge),
      ),
      width: 1.5,
    });
    ctx.globalCompositeOperation = "source-over";
  }

  private crystal(o: {
    readonly x: number;
    readonly y: number;
    readonly color: string;
  }): void {
    const y = o.y + Math.sin(this.time * BASE.crystalSpeed) * BASE.crystalBob;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(o.x, y);
    this.shape("M0 -12 L8 0 L0 12 L-8 0 Z", o.color);
    this.shape("M0 -12 L8 0 L0 0 Z", "rgba(255,255,255,0.45)");
    this.light({
      x: 0,
      y: 0,
      r: BASE.crystalGlow + Math.sin(this.time * BASE.pulse) * BASE.pulse,
      color: o.color,
      alpha: 0.7,
    });
    ctx.restore();
  }

  private plain(site: Site): void {
    const c = site.tint;
    this.oval({ x: 0, y: 8, rx: 74, ry: 26, fill: "rgba(0,0,0,0.3)" });
    this.oval({ x: 0, y: 4, rx: 64, ry: 24, fill: "#5d4c38" });
    this.oval({ x: 0, y: 0, rx: 60, ry: 21, fill: "#7a6448" });
    this.oval({ x: 0, y: -2, rx: 44, ry: 14, fill: "#8d7556" });
    this.outline({
      x: 0,
      y: 0,
      rx: 60,
      ry: 21,
      color: site.neutral ? "rgba(0,0,0,0.25)" : c.main,
      width: 2,
    });
    this.shape("M-3 -2 H3 V-46 H-3 Z", "#4a3c2c");
    this.shape("M3 -46 L28 -40 L3 -32 Z", c.main);
    this.shape("M3 -46 L28 -40 L3 -40 Z", c.light);
  }

  private hive(site: Site): void {
    const c = site.tint;
    this.oval({ x: 0, y: 6, rx: 90, ry: 34, fill: "rgba(0,0,0,0.35)" });
    this.oval({ x: -30, y: -18, rx: 50, ry: 32, fill: c.deep });
    this.oval({ x: 30, y: -14, rx: 46, ry: 30, fill: c.deep });
    this.oval({ x: 0, y: -30, rx: 58, ry: 40, fill: c.dark });
    this.oval({ x: -22, y: -6, rx: 40, ry: 24, fill: c.dark });
    this.oval({ x: 26, y: -4, rx: 38, ry: 22, fill: c.main, alpha: 0.75 });
    this.oval({ x: 6, y: -46, rx: 36, ry: 22, fill: c.main });
    this.sheen({ x: -6, y: -58, rx: 20, ry: 6 });
    for (let index = 0; index < BASE.cells; index += 1) {
      const swell =
        1 + Math.sin(this.time * BASE.pulse + index) * BASE.cellSwell;
      const x = BASE.cellStart + index * BASE.cellStep;
      const y = BASE.cellY + Math.sin(index + index) * BASE.cellSwing;
      this.oval({
        x,
        y,
        rx: BASE.cellRx * swell,
        ry: BASE.cellRy * swell,
        fill: COLOR.cell,
      });
      this.light({
        x,
        y,
        r: BASE.cellGlow * swell,
        color: c.light,
        alpha: 0.5,
      });
    }
    this.oval({ x: 44, y: -10, rx: 16, ry: 12, fill: "#2a0f04" });
    this.light({
      x: 44,
      y: -10,
      r: 16,
      color: c.main,
      alpha: BASE.mouthGlow + Math.sin(this.time + this.time) * BASE.mouthSwing,
    });
  }

  private outpost(site: Site): void {
    const c = site.tint;
    this.oval({ x: 0, y: 8, rx: 80, ry: 28, fill: "rgba(0,0,0,0.35)" });
    this.shape(
      "M62 0 L31 33 L-31 33 L-62 0 L-62 -12 L-31 21 L31 21 L62 -12 Z",
      HULL.deep,
    );
    this.shape(DECK, "#3d4a58");
    this.ctx.strokeStyle = c.main;
    this.ctx.lineWidth = 2;
    this.ctx.stroke(new Path2D(DECK));
    this.oval({ x: 0, y: -14, rx: 26, ry: 10, fill: HULL.dark });
    this.oval({ x: 0, y: -20, rx: 20, ry: 14, fill: HULL.mid });
    this.oval({ x: -5, y: -25, rx: 8, ry: 3, fill: HULL.bright, alpha: 0.7 });
    const blink = Math.sin(this.time * BASE.beacon) > 0;
    this.light({ x: -40, y: -14, r: 5, color: c.glow, alpha: blink ? 1 : 0 });
    this.light({ x: 40, y: -14, r: 5, color: c.glow, alpha: blink ? 0 : 1 });
  }

  private tower(site: Site): void {
    const c = site.tint;
    if (site.style === Style.Goo) {
      this.shape("M-10 -20 Q-14 -60 -6 -86 L6 -86 Q14 -60 10 -20 Z", c.dark);
      this.shape("M2 -20 Q8 -60 6 -86 L10 -84 Q16 -60 10 -20 Z", c.deep);
      this.oval({ x: 0, y: -94, rx: 15, ry: 12, fill: c.main });
      this.oval({ x: 0, y: -94, rx: 8, ry: 6, fill: COLOR.bulb });
      this.light({ x: 0, y: -94, r: 26, color: c.light, alpha: 0.6 });
      return;
    }
    this.shape("M-12 -14 L-6 -92 L6 -92 L12 -14 Z", HULL.mid);
    this.shape("M12 -14 L6 -92 L10 -90 L18 -18 Z", HULL.dark);
    this.shape("M-8 -60 H8 V-54 H-8 Z", c.main);
    this.crystal({ x: 0, y: -104, color: c.glow });
  }
}

const GAP = { on: 4, off: 6 } as const;
const DASH = [GAP.on, GAP.off];
const DECK = "M62 -12 L31 21 L-31 21 L-62 -12 L-31 -45 L31 -45 Z";

export const ATTACK_SECONDS = ATTACK_TIME;
export const CHARGE_SECONDS = CHARGE_TIME;
