import * as Board from "#/src/games/gears-and-goo/game/map.ts";
import { Random } from "#/src/games/gears-and-goo/game/random.ts";
import {
  Attack,
  KINDS,
  STATS,
  Style,
  TOWER,
} from "#/src/games/gears-and-goo/game/rules.ts";
import { NEUTRAL, NO_TARGET } from "#/src/games/gears-and-goo/game/world.ts";
import {
  baseOfTarget,
  isBaseTarget,
  type BaseView,
  type Lineup,
  type Picture,
  type UnitView,
} from "#/src/games/gears-and-goo/net/protocol.ts";
import {
  ATTACK_SECONDS,
  CHARGE_SECONDS,
  Painter,
} from "#/src/games/gears-and-goo/view/art.ts";
import {
  DEPTH,
  Effects,
  type Point,
} from "#/src/games/gears-and-goo/view/effects.ts";
import { alpha, tint } from "#/src/games/gears-and-goo/view/palette.ts";
import { Cue, type Sound } from "#/src/games/gears-and-goo/view/sound.ts";

export interface Match {
  readonly layout: Board.Layout;
  readonly lineup: Lineup;
  readonly seat: number;
}

export enum Alert {
  Captured = "captured",
  Lost = "lost",
  Siege = "siege",
}

export interface Notice {
  readonly alert: Alert;
  readonly base: number;
  readonly by: number;
}

interface Motion {
  phase: number;
  hit: number;
  attack: number;
  charge: number;
  shieldHit: number;
  health: number;
  shield: number;
}

interface Placed {
  readonly x: number;
  readonly y: number;
}

const VIEW = {
  span: 1000,
  minZoom: 0.3,
  maxZoom: 2.6,
  startZoom: 0.8,
  margin: 80,
  wheel: 0.0015,
  fitMargin: 0.92,
  edge: 380,
} as const;
const GROUND = {
  scale: 0.5,
  dunes: 70,
  speckles: 9000,
  ridges: 60,
  rocks: 40,
  laneWidth: 46,
  laneEdge: 64,
  clearance: 150,
} as const;
const TIMING = {
  interval: 0.1,
  smoothing: 0.2,
  maxDelta: 0.05,
  hitFlash: 0.09,
  shieldFlash: 0.35,
  stepScale: 6,
  idleSpin: 2,
} as const;
const HEIGHT = {
  base: 40,
  bite: 0.6,
  body: 0.7,
  spitter: 1.5,
  walker: 46,
  glider: 18,
  walkerReach: 26,
  healthGap: 14,
  walkerTop: 58,
  top: 1.7,
} as const;
const MARK = {
  ring: 52,
  ringAlpha: 0.8,
  ringDepth: 0.36,
  ringWidth: 3,
  holdWidth: 5,
  labelY: 30,
  pip: 3,
  pipGap: 9,
  bar: 20,
  barHeight: 3,
  towerBar: 40,
  towerY: 104,
  selectPulse: 4,
  labelSize: 12,
} as const;
const SOUND = { range: 1.2, near: 0.35 } as const;
const LANE = {
  share: 0.45,
  reach: 170,
  pick: 30,
  flow: 40,
  gap: 46,
  start: 70,
  size: 9,
  width: 4,
  alpha: 0.85,
  autoAlpha: 0.3,
  handle: 20,
  ring: 3,
  tip: 11,
  wing: 0.8,
} as const;

export interface LaneHandle {
  readonly toward: number;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly chosen: boolean;
}

const HOME = {
  loud: 20,
  speed: 3,
  bounce: 10,
  lift: 120,
  minScale: 0.6,
  arrow: 14,
  stroke: 3,
  text: 18,
  gap: 8,
  glow: 70,
  glowY: -20,
  glowAlpha: 0.5,
} as const;
const BASE_PICK = 80;
const MILLISECONDS = 1000;
const SITE_LABEL: Readonly<Record<Board.Site, string>> = {
  [Board.Site.Hq]: "HQ",
  [Board.Site.Core]: "Core",
  [Board.Site.Inner]: "",
  [Board.Site.Outpost]: "",
};
const NOISE = {
  light: "rgba(255,230,190,0.06)",
  dark: "rgba(0,0,0,0.08)",
} as const;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class Scene {
  public readonly camera: { x: number; y: number; zoom: number } = {
    x: 0,
    y: 0,
    zoom: VIEW.startZoom,
  };
  public selected: number | null = null;
  private readonly painter: Painter;
  private readonly effects = new Effects();
  private readonly ground: HTMLCanvasElement;
  private previous: Picture | null = null;
  private current: Picture | null = null;
  private arrived = 0;
  private interval: number = TIMING.interval;
  private readonly motions = new Map<number, Motion>();
  private placed = new Map<number, Placed>();
  private width = 1;
  private height = 1;
  private ratio = 1;
  private last = 0;

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    public readonly match: Match,
    private readonly sound: Sound,
    private readonly notify: (notice: Notice) => void,
  ) {
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      throw new Error("Canvas 2D is not available");
    }
    this.painter = new Painter(ctx);
    this.ground = this.paintGround();
    const home =
      match.layout.bases.find((base) => base.seat === match.seat) ??
      match.layout.bases[0];
    this.camera.x = home?.x ?? match.layout.size / (1 + 1);
    this.camera.y = home?.y ?? match.layout.size / (1 + 1);
  }

  public get picture(): Picture | null {
    return this.current;
  }

  public get scale(): number {
    return (this.camera.zoom * Math.max(this.width, this.height)) / VIEW.span;
  }

  public push(picture: Picture, now: number): void {
    const before = this.current;
    if (before !== null) {
      const gap = (now - this.arrived) / MILLISECONDS;
      this.interval = lerp(
        this.interval,
        Math.min(gap, TIMING.interval + TIMING.interval),
        TIMING.smoothing,
      );
      this.react(before, picture);
    }
    this.previous = before;
    this.current = picture;
    this.arrived = now;
  }

  public resize(): void {
    const ratio = Math.min(1 + 1, globalThis.devicePixelRatio || 1);
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    if (
      this.canvas.width !== Math.round(width * ratio) ||
      this.canvas.height !== Math.round(height * ratio)
    ) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    this.clamp();
  }

  public pan(dx: number, dy: number): void {
    this.camera.x -= dx / this.scale;
    this.camera.y -= dy / this.scale / DEPTH;
    this.clamp();
  }

  public zoomAt(factor: number, screenX: number, screenY: number): void {
    const before = this.toWorld(screenX, screenY);
    this.camera.zoom = Math.max(
      this.minZoom(),
      Math.min(VIEW.maxZoom, this.camera.zoom * factor),
    );
    const after = this.toWorld(screenX, screenY);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.clamp();
  }

  public wheelFactor(delta: number): number {
    return Math.exp(-delta * VIEW.wheel);
  }

  public fit(): void {
    this.camera.zoom = this.minZoom();
    this.lookAt(
      this.match.layout.size / (1 + 1),
      this.match.layout.size / (1 + 1),
    );
  }

  public home(): void {
    const home = this.match.layout.bases.find(
      (base) => base.seat === this.match.seat,
    );
    if (home !== undefined) {
      this.focus(home.id);
    }
  }

  public lookAt(x: number, y: number): void {
    this.camera.x = x;
    this.camera.y = y;
    this.clamp();
  }

  private minZoom(): number {
    const size = this.match.layout.size;
    const span = Math.max(this.width, this.height);
    const fit = Math.min(
      (this.width * VIEW.span) / (size * span),
      (this.height * VIEW.span) / (size * DEPTH * span),
    );
    return Math.min(VIEW.minZoom, fit * VIEW.fitMargin);
  }

  public focus(base: number): void {
    const spec = this.match.layout.bases[base];
    if (spec !== undefined) {
      this.camera.x = spec.x;
      this.camera.y = spec.y;
      this.clamp();
    }
  }

  public toWorld(
    screenX: number,
    screenY: number,
  ): { readonly x: number; readonly y: number } {
    const s = this.scale;
    return {
      x: (screenX - this.width / (1 + 1)) / s + this.camera.x,
      y:
        ((screenY - this.height / (1 + 1)) / s + this.camera.y * DEPTH) / DEPTH,
    };
  }

  public toScreen(
    x: number,
    y: number,
  ): { readonly x: number; readonly y: number } {
    const s = this.scale;
    return {
      x: (x - this.camera.x) * s + this.width / (1 + 1),
      y: (y - this.camera.y) * DEPTH * s + this.height / (1 + 1),
    };
  }

  public pick(screenX: number, screenY: number): number | null {
    let best: number | null = null;
    let bestGap: number = BASE_PICK;
    for (const base of this.match.layout.bases) {
      const at = this.toScreen(base.x, base.y);
      const gap =
        Math.hypot(
          at.x - screenX,
          (at.y - HEIGHT.base * this.scale - screenY) * (1 + 1) * DEPTH,
        ) / this.scale;
      if (gap < bestGap) {
        best = base.id;
        bestGap = gap;
      }
    }
    return best;
  }

  public visible(x: number, y: number): boolean {
    const at = this.toScreen(x, y);
    return at.x > 0 && at.y > 0 && at.x < this.width && at.y < this.height;
  }

  public frame(now: number): void {
    const dt = Math.min(
      TIMING.maxDelta,
      Math.max(0, (now - this.last) / MILLISECONDS),
    );
    this.last = now;
    this.resize();
    this.painter.time += dt;
    this.effects.update(dt);
    this.animate(dt);
    const ctx = this.painter.ctx;
    const s = this.scale;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.fillStyle = "#2b2219";
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.setTransform(
      s * this.ratio,
      0,
      0,
      s * this.ratio,
      (this.width / (1 + 1) - this.camera.x * s) * this.ratio,
      (this.height / (1 + 1) - this.camera.y * DEPTH * s) * this.ratio,
    );
    const size = this.match.layout.size;
    ctx.drawImage(this.ground, 0, 0, size, size * DEPTH);
    this.effects.drawGround(this.painter);
    this.drawLanes();
    this.place(now);
    this.drawMarks();
    this.drawShadows();
    this.effects.drawShadows(this.painter);
    this.drawBodies();
    this.effects.drawAir(this.painter);
    this.effects.drawLight(this.painter);
    this.drawLabels();
    this.drawHome();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  public dispose(): void {
    this.effects.clear();
  }

  private clamp(): void {
    const size = this.match.layout.size;
    const halfWidth = this.width / (1 + 1) / this.scale;
    const halfHeight = this.height / (1 + 1) / this.scale / DEPTH;
    const keep = (value: number, half: number): number => {
      if (half * (1 + 1) > size) {
        return size / (1 + 1);
      }
      const edge = Math.min(half, VIEW.edge);
      return Math.max(edge, Math.min(size - edge, value));
    };
    this.camera.x = keep(this.camera.x, halfWidth);
    this.camera.y = keep(this.camera.y, halfHeight);
  }

  private place(now: number): void {
    const current = this.current;
    const placed = new Map<number, Placed>();
    if (current === null) {
      this.placed = placed;
      return;
    }
    const t = Math.min(
      1,
      Math.max(0, (now - this.arrived) / MILLISECONDS / this.interval),
    );
    const before = new Map(
      (this.previous?.units ?? []).map((unit) => [unit.id, unit]),
    );
    for (const unit of current.units) {
      const old = before.get(unit.id);
      placed.set(
        unit.id,
        old === undefined
          ? unit
          : { x: lerp(old.x, unit.x, t), y: lerp(old.y, unit.y, t) },
      );
    }
    this.placed = placed;
  }

  private animate(dt: number): void {
    const current = this.current;
    if (current === null) {
      return;
    }
    for (const unit of current.units) {
      const motion = this.motion(unit);
      const speed = unit.moving
        ? STATS[unit.kind].speed / TIMING.stepScale
        : TIMING.idleSpin;
      motion.phase += dt * speed;
      motion.hit = Math.max(0, motion.hit - dt);
      motion.attack = Math.max(0, motion.attack - dt);
      motion.shieldHit = Math.max(0, motion.shieldHit - dt);
      motion.charge = unit.charging
        ? Math.min(1, motion.charge + dt / CHARGE_SECONDS)
        : 0;
    }
  }

  private motion(unit: UnitView): Motion {
    let motion = this.motions.get(unit.id);
    if (motion === undefined) {
      motion = {
        phase: unit.id,
        hit: 0,
        attack: 0,
        charge: 0,
        shieldHit: 0,
        health: unit.health,
        shield: unit.shield,
      };
      this.motions.set(unit.id, motion);
    }
    return motion;
  }

  private react(before: Picture, after: Picture): void {
    const old = new Map(before.units.map((unit) => [unit.id, unit]));
    const fresh = new Map(after.units.map((unit) => [unit.id, unit]));
    for (const unit of after.units) {
      const previous = old.get(unit.id);
      const motion = this.motion(unit);
      if (previous === undefined) {
        this.effects.spawn({ x: unit.x, y: unit.y, h: 0 }, tint(unit.owner));
        continue;
      }
      if (unit.health < motion.health) {
        motion.hit = TIMING.hitFlash;
      }
      if (unit.shield < motion.shield) {
        motion.shieldHit = TIMING.shieldFlash;
      }
      motion.health = unit.health;
      motion.shield = unit.shield;
      if (unit.shots !== previous.shots) {
        motion.attack = ATTACK_SECONDS;
        this.shoot(unit, after, fresh);
      }
    }
    for (const unit of before.units) {
      if (!fresh.has(unit.id)) {
        this.die(unit);
      }
    }
    for (const [id, base] of after.bases.entries()) {
      const was = before.bases[id];
      if (was === undefined) {
        continue;
      }
      if (base.shots !== was.shots && base.target !== NO_TARGET) {
        this.towerShot(id, base, after, fresh);
      }
      this.compare(id, was, base);
    }
  }

  private compare(id: number, was: BaseView, base: BaseView): void {
    const spec = this.match.layout.bases[id];
    if (spec === undefined) {
      return;
    }
    const mine = this.team(base.owner) === this.myTeam();
    if (base.owner !== was.owner) {
      this.effects.capture(
        { x: spec.x, y: spec.y, h: HEIGHT.base },
        tint(base.owner),
      );
      const wasMine = this.team(was.owner) === this.myTeam();
      if (mine && !wasMine) {
        this.sound.play(Cue.Capture);
        this.notify({ alert: Alert.Captured, base: id, by: base.owner });
      } else if (wasMine && !mine) {
        this.sound.play(Cue.Lost);
        this.notify({ alert: Alert.Lost, base: id, by: base.owner });
      }
      return;
    }
    if (mine && base.attackers !== NEUTRAL && was.attackers === NEUTRAL) {
      this.notify({ alert: Alert.Siege, base: id, by: base.attackers });
    }
  }

  private team(owner: number): number {
    return this.match.lineup.entrants[owner]?.team ?? NEUTRAL;
  }

  private myTeam(): number {
    return this.team(this.match.seat);
  }

  private loudness(x: number, y: number): number {
    const center = this.toWorld(this.width / (1 + 1), this.height / (1 + 1));
    const reach = (this.width / this.scale) * SOUND.range;
    const gap = Math.hypot(x - center.x, (y - center.y) * DEPTH);
    if (gap > reach) {
      return 0;
    }
    return (
      Math.max(SOUND.near, 1 - gap / reach) * Math.min(1, this.camera.zoom)
    );
  }

  private muzzle(unit: UnitView): Point {
    const stats = STATS[unit.kind];
    if (stats.attack === Attack.Bolt) {
      return {
        x: unit.x + unit.face * HEIGHT.glider,
        y: unit.y,
        h: stats.hover,
      };
    }
    if (stats.attack === Attack.Beam) {
      return { x: unit.x, y: unit.y, h: stats.hover };
    }
    if (stats.attack === Attack.Plasma) {
      return {
        x: unit.x + unit.face * HEIGHT.walkerReach,
        y: unit.y,
        h: HEIGHT.walker,
      };
    }
    if (stats.attack === Attack.Glob) {
      return {
        x: unit.x + unit.face * stats.radius,
        y: unit.y,
        h: stats.radius * HEIGHT.spitter,
      };
    }
    return {
      x: unit.x + unit.face * stats.radius,
      y: unit.y,
      h: stats.radius * HEIGHT.bite,
    };
  }

  private aim(
    target: number,
    picture: Picture,
    units: ReadonlyMap<number, UnitView>,
  ): Point | null {
    if (target === NO_TARGET) {
      return null;
    }
    if (isBaseTarget(target)) {
      const spec = this.match.layout.bases[baseOfTarget(target)];
      return spec === undefined
        ? null
        : { x: spec.x, y: spec.y, h: TOWER.height * DEPTH };
    }
    const unit = units.get(target);
    if (unit === undefined || picture.units.length === 0) {
      return null;
    }
    const stats = STATS[unit.kind];
    return {
      x: unit.x,
      y: unit.y,
      h: stats.hover > 0 ? stats.hover : stats.radius * HEIGHT.body,
    };
  }

  private shoot(
    unit: UnitView,
    picture: Picture,
    units: ReadonlyMap<number, UnitView>,
  ): void {
    const target = this.aim(unit.target, picture, units);
    if (target === null) {
      return;
    }
    const stats = STATS[unit.kind];
    this.effects.attack(
      stats.attack,
      this.muzzle(unit),
      target,
      tint(unit.owner),
    );
    const volume = this.loudness(unit.x, unit.y);
    switch (stats.attack) {
      case Attack.Bite: {
        this.sound.play(Cue.Bite, volume);
        return;
      }
      case Attack.Glob: {
        this.sound.play(Cue.Glob, volume);
        return;
      }
      case Attack.Bolt: {
        this.sound.play(Cue.Bolt, volume);
        return;
      }
      case Attack.Beam: {
        this.sound.play(Cue.Beam, volume);
        return;
      }
      case Attack.Plasma: {
        this.sound.play(Cue.Plasma, volume);
        return;
      }
    }
  }

  private towerShot(
    id: number,
    base: BaseView,
    picture: Picture,
    units: ReadonlyMap<number, UnitView>,
  ): void {
    const spec = this.match.layout.bases[id];
    const target = this.aim(base.target, picture, units);
    if (spec === undefined || target === null) {
      return;
    }
    this.effects.tower(
      base.style,
      { x: spec.x, y: spec.y, h: TOWER.height },
      target,
      tint(base.owner),
    );
    this.sound.play(
      base.style === Style.Goo ? Cue.Glob : Cue.Beam,
      this.loudness(spec.x, spec.y),
    );
  }

  private die(unit: UnitView): void {
    const stats = STATS[unit.kind];
    const at = this.placed.get(unit.id) ?? unit;
    this.motions.delete(unit.id);
    this.effects.death(
      stats.style,
      {
        x: at.x,
        y: at.y,
        h: stats.hover > 0 ? stats.hover : stats.radius * HEIGHT.bite,
      },
      stats.radius,
      tint(unit.owner),
    );
    this.sound.play(
      stats.style === Style.Goo ? Cue.Splat : Cue.Clank,
      this.loudness(at.x, at.y),
    );
  }

  private drawMarks(): void {
    const picture = this.current;
    if (picture === null) {
      return;
    }
    for (const [id, base] of picture.bases.entries()) {
      const spec = this.match.layout.bases[id];
      if (spec === undefined) {
        continue;
      }
      const color = tint(base.owner);
      const x = spec.x;
      const y = spec.y * DEPTH;
      const large =
        spec.site === Board.Site.Hq || spec.site === Board.Site.Core;
      const radius = large ? MARK.ring * (1 + MARK.ringDepth) : MARK.ring;
      this.painter.outline({
        x,
        y,
        rx: radius,
        ry: radius * DEPTH,
        color: alpha(color.main, MARK.ringAlpha),
        width: MARK.ringWidth,
      });
      if (this.selected === id) {
        const pulse =
          Math.sin(this.painter.time * MARK.selectPulse) * MARK.selectPulse;
        this.painter.outline({
          x,
          y,
          rx: radius + MARK.pipGap + pulse,
          ry: (radius + MARK.pipGap + pulse) * DEPTH,
          color: "#fff6e0",
          width: 2,
        });
      }
      if (base.hold < 1) {
        const ctx = this.painter.ctx;
        ctx.strokeStyle = tint(base.attackers).main;
        ctx.lineWidth = MARK.holdWidth;
        ctx.beginPath();
        ctx.ellipse(
          x,
          y,
          radius,
          radius * DEPTH,
          0,
          -Math.PI / (1 + 1),
          -Math.PI / (1 + 1) + (1 - base.hold) * Math.PI * (1 + 1),
        );
        ctx.stroke();
      }
    }
  }

  private drawShadows(): void {
    const picture = this.current;
    if (picture === null) {
      return;
    }
    const ctx = this.painter.ctx;
    for (const unit of picture.units) {
      const at = this.placed.get(unit.id) ?? unit;
      ctx.save();
      ctx.translate(at.x, at.y * DEPTH);
      this.painter.shadow(unit.kind);
      ctx.restore();
    }
  }

  private drawBodies(): void {
    const picture = this.current;
    if (picture === null) {
      return;
    }
    const ctx = this.painter.ctx;
    const items: { readonly y: number; readonly draw: () => void }[] = [];
    for (const [id, base] of picture.bases.entries()) {
      const spec = this.match.layout.bases[id];
      if (spec !== undefined) {
        items.push({
          y: spec.y,
          draw: () => {
            this.drawBase(spec, base);
          },
        });
      }
    }
    for (const unit of picture.units) {
      const at = this.placed.get(unit.id) ?? unit;
      items.push({
        y: at.y,
        draw: () => {
          this.drawUnit(unit, at);
        },
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const item of items) {
      item.draw();
    }
    ctx.globalAlpha = 1;
  }

  private drawBase(spec: Board.BaseSpec, base: BaseView): void {
    const ctx = this.painter.ctx;
    ctx.save();
    ctx.translate(spec.x, spec.y * DEPTH);
    this.painter.base({
      style: base.style,
      tower: base.tower > 0,
      large: spec.site === Board.Site.Hq || spec.site === Board.Site.Core,
      core: spec.site === Board.Site.Core,
      tint: tint(base.owner),
      neutral: base.owner === NEUTRAL,
    });
    ctx.restore();
  }

  private drawUnit(unit: UnitView, at: Placed): void {
    const ctx = this.painter.ctx;
    const motion = this.motion(unit);
    ctx.save();
    ctx.translate(at.x, at.y * DEPTH);
    this.painter.unit({
      kind: unit.kind,
      face: unit.face,
      moving: unit.moving,
      phase: motion.phase,
      attack: motion.attack,
      charge: motion.charge,
      shield: unit.shield,
      shieldHit: motion.shieldHit,
      hit: motion.hit,
      tint: tint(unit.owner),
    });
    ctx.restore();
    if (unit.health < 1 && this.camera.zoom > 1) {
      const top = this.barHeight(unit);
      const x = at.x - MARK.bar / (1 + 1);
      const y = at.y * DEPTH - top - MARK.pipGap;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x, y, MARK.bar, MARK.barHeight);
      ctx.fillStyle = tint(unit.owner).main;
      ctx.fillRect(x, y, MARK.bar * unit.health, MARK.barHeight);
    }
  }

  private barHeight(unit: UnitView): number {
    const stats = STATS[unit.kind];
    if (unit.kind === KINDS[Style.Gears].tank) {
      return HEIGHT.walkerTop;
    }
    return stats.hover > 0
      ? stats.hover + HEIGHT.healthGap
      : stats.radius * HEIGHT.top;
  }

  private drawLabels(): void {
    const picture = this.current;
    if (picture === null) {
      return;
    }
    const ctx = this.painter.ctx;
    ctx.textAlign = "center";
    ctx.font = `700 ${String(MARK.labelSize)}px "Chakra Petch", system-ui, sans-serif`;
    for (const [id, base] of picture.bases.entries()) {
      const spec = this.match.layout.bases[id];
      if (spec === undefined) {
        continue;
      }
      const x = spec.x;
      const y = spec.y * DEPTH + MARK.labelY;
      const label = this.label(spec, base);
      ctx.fillStyle = "rgba(20,16,12,0.7)";
      const width = ctx.measureText(label).width + MARK.pipGap;
      ctx.fillRect(
        x - width / (1 + 1),
        y - MARK.labelSize,
        width,
        MARK.labelSize + MARK.pip + MARK.pip,
      );
      ctx.fillStyle = tint(base.owner).light;
      ctx.fillText(label, x, y);
      if (base.tower > 0 && base.tower < 1) {
        const top = spec.y * DEPTH - MARK.towerY;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(
          x - MARK.towerBar / (1 + 1),
          top,
          MARK.towerBar,
          MARK.barHeight + 1,
        );
        ctx.fillStyle = tint(base.owner).main;
        ctx.fillRect(
          x - MARK.towerBar / (1 + 1),
          top,
          MARK.towerBar * base.tower,
          MARK.barHeight + 1,
        );
      }
    }
  }

  public laneHandles(): readonly LaneHandle[] {
    const picture = this.current;
    const id = this.selected;
    const spec = id === null ? undefined : this.match.layout.bases[id];
    const base = id === null ? undefined : picture?.bases[id];
    if (spec === undefined || base?.owner !== this.match.seat) {
      return [];
    }
    return (this.match.layout.neighbors[spec.id] ?? []).flatMap((toward) => {
      const other = this.match.layout.bases[toward];
      if (other === undefined) {
        return [];
      }
      const length = Math.hypot(other.x - spec.x, other.y - spec.y) || 1;
      const reach = Math.min(length * LANE.share, LANE.reach);
      return [
        {
          toward,
          x: spec.x + ((other.x - spec.x) / length) * reach,
          y: spec.y + ((other.y - spec.y) / length) * reach,
          angle: Math.atan2((other.y - spec.y) * DEPTH, other.x - spec.x),
          chosen: base.lane === toward,
        },
      ];
    });
  }

  public pickLane(screenX: number, screenY: number): number | undefined {
    for (const handle of this.laneHandles()) {
      const at = this.toScreen(handle.x, handle.y);
      if (Math.hypot(at.x - screenX, at.y - screenY) < LANE.pick) {
        return handle.toward;
      }
    }
    return undefined;
  }

  public autoGoal(id: number): number | null {
    const picture = this.current;
    const team = this.team(picture?.bases[id]?.owner ?? NEUTRAL);
    if (picture === null) {
      return null;
    }
    return Board.nextHop(
      this.match.layout,
      id,
      (other) => this.team(picture.bases[other]?.owner ?? NEUTRAL) !== team,
    );
  }

  private drawLanes(): void {
    const picture = this.current;
    if (picture === null) {
      return;
    }
    const ctx = this.painter.ctx;
    const flow = (this.painter.time * LANE.flow) % LANE.gap;
    for (const [id, base] of picture.bases.entries()) {
      if (base.owner !== this.match.seat || base.style === null) {
        continue;
      }
      const spec = this.match.layout.bases[id];
      const toward = base.lane ?? this.autoGoal(id);
      const other =
        toward === null ? undefined : this.match.layout.bases[toward];
      if (spec === undefined || other === undefined) {
        continue;
      }
      const ax = spec.x;
      const ay = spec.y * DEPTH;
      const bx = other.x;
      const by = other.y * DEPTH;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const ux = (bx - ax) / length;
      const uy = (by - ay) / length;
      ctx.save();
      ctx.globalAlpha = base.lane === null ? LANE.autoAlpha : LANE.alpha;
      ctx.strokeStyle = tint(base.owner).light;
      ctx.lineWidth = LANE.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (
        let along = LANE.start + flow;
        along < length - LANE.start;
        along += LANE.gap
      ) {
        const x = ax + ux * along;
        const y = ay + uy * along;
        ctx.beginPath();
        ctx.moveTo(
          x - ux * LANE.size - uy * LANE.size,
          y - uy * LANE.size + ux * LANE.size,
        );
        ctx.lineTo(x, y);
        ctx.lineTo(
          x - ux * LANE.size + uy * LANE.size,
          y - uy * LANE.size - ux * LANE.size,
        );
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const handle of this.laneHandles()) {
      const x = handle.x;
      const y = handle.y * DEPTH;
      const grow = 1 / Math.max(HOME.minScale, this.camera.zoom);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(grow, grow);
      ctx.fillStyle = handle.chosen
        ? tint(this.match.seat).main
        : "rgba(20,16,12,0.85)";
      ctx.strokeStyle = handle.chosen ? "#fff6e0" : tint(this.match.seat).light;
      ctx.lineWidth = LANE.ring;
      ctx.beginPath();
      ctx.arc(0, 0, LANE.handle, 0, Math.PI + Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(handle.angle);
      ctx.fillStyle = "#fff6e0";
      ctx.beginPath();
      ctx.moveTo(LANE.tip, 0);
      ctx.lineTo(-LANE.tip / (1 + 1), -LANE.tip * LANE.wing);
      ctx.lineTo(-LANE.tip / (1 + 1), LANE.tip * LANE.wing);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawHome(): void {
    const picture = this.current;
    const spec = this.match.layout.bases.find(
      (base) => base.seat === this.match.seat,
    );
    if (
      picture === null ||
      spec === undefined ||
      picture.bases[spec.id]?.owner !== this.match.seat
    ) {
      return;
    }
    const ctx = this.painter.ctx;
    const time = this.painter.time;
    const strong = time < HOME.loud;
    const bounce = Math.abs(Math.sin(time * HOME.speed)) * HOME.bounce;
    const x = spec.x;
    const y = spec.y * DEPTH - HOME.lift - bounce;
    const color = tint(this.match.seat);
    ctx.save();
    ctx.translate(x, y);
    const grow = 1 / Math.max(HOME.minScale, this.camera.zoom);
    ctx.scale(grow, grow);
    if (strong) {
      this.painter.light({
        x: 0,
        y: HOME.glowY,
        r: HOME.glow,
        color: color.glow,
        alpha: HOME.glowAlpha,
      });
    }
    ctx.fillStyle = color.main;
    ctx.strokeStyle = "#1a140e";
    ctx.lineWidth = HOME.stroke;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-HOME.arrow, -HOME.arrow);
    ctx.lineTo(-HOME.arrow / (1 + 1), -HOME.arrow);
    ctx.lineTo(-HOME.arrow / (1 + 1), -HOME.arrow - HOME.arrow);
    ctx.lineTo(HOME.arrow / (1 + 1), -HOME.arrow - HOME.arrow);
    ctx.lineTo(HOME.arrow / (1 + 1), -HOME.arrow);
    ctx.lineTo(HOME.arrow, -HOME.arrow);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.font = `800 ${String(HOME.text)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = HOME.stroke + HOME.stroke;
    ctx.strokeText("YOU", 0, -HOME.arrow - HOME.arrow - HOME.gap);
    ctx.fillStyle = "#fff6e0";
    ctx.fillText("YOU", 0, -HOME.arrow - HOME.arrow - HOME.gap);
    ctx.restore();
  }

  private label(spec: Board.BaseSpec, base: BaseView): string {
    const site =
      spec.seat === this.match.seat && base.owner === this.match.seat
        ? "Your HQ"
        : SITE_LABEL[spec.site];
    if (base.style === null) {
      return site === "" ? "Base" : site;
    }
    const unit = STATS[KINDS[base.style][base.role]].name;
    const level = `L${String(base.level)}`;
    return site === "" ? `${unit} ${level}` : `${site} · ${unit} ${level}`;
  }

  private paintGround(): HTMLCanvasElement {
    const size = this.match.layout.size;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(size * GROUND.scale);
    canvas.height = Math.round(size * DEPTH * GROUND.scale);
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return canvas;
    }
    const painter = new Painter(ctx);
    const random = new Random(size);
    ctx.scale(GROUND.scale, GROUND.scale);
    ctx.fillStyle = "#3b3024";
    ctx.fillRect(0, 0, size, size * DEPTH);
    for (let index = 0; index < GROUND.dunes; index += 1) {
      painter.oval({
        x: random.range(0, size),
        y: random.range(0, size * DEPTH),
        rx: random.range(
          GROUND.laneEdge + GROUND.laneEdge,
          GROUND.clearance + GROUND.clearance,
        ),
        ry: random.range(GROUND.laneWidth, GROUND.laneEdge + GROUND.laneEdge),
        fill: random.chance(1 / (1 + 1)) ? "#45372a" : "#33291f",
        alpha: 0.5,
      });
    }
    ctx.lineCap = "round";
    for (const [a, b] of this.match.layout.lanes) {
      const from = this.match.layout.bases[a];
      const to = this.match.layout.bases[b];
      if (from === undefined || to === undefined) {
        continue;
      }
      painter.line({
        ax: from.x,
        ay: from.y * DEPTH,
        bx: to.x,
        by: to.y * DEPTH,
        color: "rgba(30,22,14,0.35)",
        width: GROUND.laneEdge,
      });
      painter.line({
        ax: from.x,
        ay: from.y * DEPTH,
        bx: to.x,
        by: to.y * DEPTH,
        color: "#5a4733",
        width: GROUND.laneWidth,
      });
    }
    for (let index = 0; index < GROUND.speckles; index += 1) {
      ctx.fillStyle = random.chance(1 / (1 + 1)) ? NOISE.light : NOISE.dark;
      ctx.fillRect(
        random.range(0, size),
        random.range(0, size * DEPTH),
        1 + random.next(),
        1,
      );
    }
    for (let index = 0; index < GROUND.ridges; index += 1) {
      const x = random.range(0, size);
      const y = random.range(0, size * DEPTH);
      painter.curve({
        ax: x,
        ay: y,
        cx: x + GROUND.laneWidth,
        cy: y - GROUND.laneWidth / GROUND.laneEdge,
        bx: x + GROUND.laneEdge + GROUND.laneWidth,
        by: y,
        color: "rgba(255,230,190,0.05)",
        width: 2,
      });
    }
    for (let index = 0; index < GROUND.rocks; index += 1) {
      const x = random.range(0, size);
      const y = random.range(0, size);
      const clear = this.match.layout.bases.every(
        (base) =>
          Math.hypot(base.x - x, base.y - y) >
          GROUND.clearance + GROUND.clearance,
      );
      if (clear) {
        this.rock(
          painter,
          x,
          y * DEPTH,
          random.range(GROUND.laneWidth / (1 + 1 + 1), GROUND.laneWidth),
        );
      }
    }
    return canvas;
  }

  private rock(painter: Painter, x: number, y: number, size: number): void {
    const ctx = painter.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    painter.oval({ x: 0.3, y: 0.2, rx: 1.1, ry: 0.4, fill: "rgba(0,0,0,0.3)" });
    painter.shape("M-1 0 L-0.6 -0.8 L0.4 -1 L1 -0.2 L0.8 0.1 Z", "#5a4a38");
    painter.shape("M-0.6 -0.8 L0.4 -1 L0.2 -0.5 L-0.5 -0.45 Z", "#6e5c46");
    ctx.restore();
  }
}
