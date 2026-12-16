import type * as Board from "#/src/games/gears-and-goo/game/map.ts";
import { Random } from "#/src/games/gears-and-goo/game/random.ts";
import { Style } from "#/src/games/gears-and-goo/game/rules.ts";
import { NEUTRAL } from "#/src/games/gears-and-goo/game/world.ts";
import type { BaseView } from "#/src/games/gears-and-goo/net/protocol.ts";
import { Painter } from "#/src/games/gears-and-goo/view/art.ts";
import { DEPTH } from "#/src/games/gears-and-goo/view/effects.ts";
import { alpha, tint } from "#/src/games/gears-and-goo/view/palette.ts";

export enum Prop {
  Rock = "rock",
  Mesa = "mesa",
  Crystal = "crystal",
  Cactus = "cactus",
  Crack = "crack",
  Crater = "crater",
  Pillar = "pillar",
  Bones = "bones",
}

export interface Biome {
  readonly name: string;
  readonly void: string;
  readonly ground: string;
  readonly dunes: readonly [string, string];
  readonly lane: string;
  readonly laneEdge: string;
  readonly speck: readonly [string, string];
  readonly rock: readonly [string, string, string];
  readonly crack: string;
  readonly glow: string | null;
  readonly accent: string;
  readonly props: Readonly<Partial<Record<Prop, number>>>;
}

const DUNES: Biome = {
  name: "Dune Sea",
  void: "#2b2219",
  ground: "#3b3024",
  dunes: ["#45372a", "#33291f"],
  lane: "#5a4733",
  laneEdge: "rgba(30,22,14,0.35)",
  speck: ["rgba(255,230,190,0.06)", "rgba(0,0,0,0.08)"],
  rock: ["#5a4a38", "#6e5c46", "#3f3326"],
  crack: "rgba(20,14,8,0.45)",
  glow: null,
  accent: "#6c9a4c",
  props: {
    [Prop.Rock]: 34,
    [Prop.Cactus]: 26,
    [Prop.Bones]: 10,
    [Prop.Crater]: 5,
  },
};

const CANYON: Biome = {
  name: "Red Canyon",
  void: "#25120c",
  ground: "#5b2f1f",
  dunes: ["#6c3a25", "#4a2317"],
  lane: "#80492f",
  laneEdge: "rgba(40,14,6,0.4)",
  speck: ["rgba(255,200,160,0.07)", "rgba(30,5,0,0.1)"],
  rock: ["#7a3d26", "#9a5234", "#52281a"],
  crack: "rgba(30,8,2,0.55)",
  glow: null,
  accent: "#e0915e",
  props: {
    [Prop.Mesa]: 13,
    [Prop.Rock]: 30,
    [Prop.Crack]: 10,
    [Prop.Bones]: 6,
  },
};

const CRYSTAL: Biome = {
  name: "Crystal Flats",
  void: "#17142a",
  ground: "#38344d",
  dunes: ["#433e5d", "#2c2940"],
  lane: "#5a5478",
  laneEdge: "rgba(15,12,30,0.4)",
  speck: ["rgba(220,230,255,0.08)", "rgba(0,0,20,0.12)"],
  rock: ["#4d4868", "#6a6490", "#332f48"],
  crack: "rgba(235,240,255,0.35)",
  glow: null,
  accent: "#7fe8ff",
  props: {
    [Prop.Crystal]: 34,
    [Prop.Rock]: 18,
    [Prop.Crack]: 14,
    [Prop.Crater]: 8,
  },
};

const ASH: Biome = {
  name: "Ash Wastes",
  void: "#110f0f",
  ground: "#2b2725",
  dunes: ["#36302d", "#1f1b1a"],
  lane: "#4a3c33",
  laneEdge: "rgba(0,0,0,0.45)",
  speck: ["rgba(255,200,170,0.05)", "rgba(0,0,0,0.14)"],
  rock: ["#3a3532", "#524b46", "#211e1c"],
  crack: "rgba(255,110,40,0.85)",
  glow: "#ff7a2e",
  accent: "#ff7a2e",
  props: {
    [Prop.Pillar]: 16,
    [Prop.Rock]: 26,
    [Prop.Crack]: 18,
    [Prop.Crater]: 10,
  },
};

export const BIOMES: readonly Biome[] = [DUNES, CANYON, CRYSTAL, ASH];

export function biomeFor(seed: number): Biome {
  return BIOMES[Math.abs(Math.trunc(seed)) % BIOMES.length] ?? DUNES;
}

const TAU = Math.PI + Math.PI;
const HALF = 0.5;
const GROUND = {
  scale: 0.5,
  dunes: 70,
  duneMin: 128,
  duneMax: 300,
  duneRyMin: 46,
  duneRyMax: 128,
  speckles: 9000,
  ridges: 60,
  ridgeRise: 0.7,
  ridgeLength: 110,
  ridgeBend: 46,
  laneWidth: 46,
  laneEdge: 64,
  baseClearance: 260,
  laneClearance: 80,
  tries: 6,
} as const;
const SIZE: Readonly<
  Record<Prop, { readonly low: number; readonly high: number }>
> = {
  [Prop.Rock]: { low: 15, high: 46 },
  [Prop.Mesa]: { low: 70, high: 140 },
  [Prop.Crystal]: { low: 14, high: 30 },
  [Prop.Cactus]: { low: 14, high: 26 },
  [Prop.Crack]: { low: 60, high: 160 },
  [Prop.Crater]: { low: 40, high: 90 },
  [Prop.Pillar]: { low: 14, high: 26 },
  [Prop.Bones]: { low: 14, high: 24 },
};
const CRYSTALS = ["#7fe8ff", "#ff9be6", "#b7a6ff"] as const;
const SHAPE = {
  bandAlpha: 0.35,
  crystalShards: 4,
  crystalSpread: 0.5,
  crystalHeight: 2.4,
  crystalWidth: 0.28,
  crystalAlpha: 0.75,
  cactusWidth: 0.45,
  cactusShine: 0.12,
  crackSteps: 6,
  crackJitter: 0.07,
  crackWidth: 2,
  crackHalo: 6,
  crackGlow: 10,
  crackGlowAlpha: 0.18,
  crackHaloAlpha: 0.35,
  pillarCount: 3,
  pillarGap: 0.8,
  pillarHeight: 3,
  pillarMin: 0.6,
  pillarWidth: 0.4,
  pillarCap: 0.2,
  boneWidth: 0.12,
  ribs: 4,
  ribStart: 0.6,
  ribStep: 0.3,
} as const;
const INK = {
  shadow: "rgba(0,0,0,0.3)",
  shade: "rgba(0,0,0,0.25)",
  pit: "rgba(0,0,0,0.35)",
  rim: "rgba(255,255,255,0.12)",
  facet: "rgba(255,255,255,0.35)",
  shine: "rgba(255,255,255,0.18)",
  bone: "#d9ccb0",
  skull: "#e8dcc0",
} as const;
const PATH = {
  rock: "M-1 0 L-0.6 -0.8 L0.4 -1 L1 -0.2 L0.8 0.1 Z",
  rockLight: "M-0.6 -0.8 L0.4 -1 L0.2 -0.5 L-0.5 -0.45 Z",
  rockDark: "M0.4 -1 L1 -0.2 L0.8 0.1 L0.2 -0.5 Z",
  mesa: "M-1 0 L-0.8 -0.55 L0.8 -0.55 L1 0 Z",
  mesaShade: "M-0.2 0 L-0.08 -0.55 L0.8 -0.55 L1 0 Z",
  shard: "M-1 0 V-0.8 L0 -1 L1 -0.8 V0 Z",
  shardFacet: "M0 0 V-1 L1 -0.8 V0 Z",
  cactus: "M0 0 V-2.4 M0 -1.08 L-0.9 -1.2 V-1.92 M0 -1.44 L0.72 -1.49 V-2.16",
  cactusShine: "M-0.08 -0.2 V-2.4",
  spine: "M-1 0 L1 -0.1",
} as const;

interface Segment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
}

interface Placed {
  readonly x: number;
  readonly y: number;
  readonly prop: Prop;
  readonly size: number;
}

function segmentGap(x: number, y: number, s: Segment): number {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const length = dx * dx + dy * dy || 1;
  const t = Math.max(
    0,
    Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / length),
  );
  return Math.hypot(x - (s.ax + dx * t), y - (s.ay + dy * t));
}

function lanes(layout: Board.Layout): Segment[] {
  return layout.lanes.flatMap(([a, b]) => {
    const from = layout.bases[a];
    const to = layout.bases[b];
    return from === undefined || to === undefined
      ? []
      : [{ ax: from.x, ay: from.y, bx: to.x, by: to.y }];
  });
}

function spot(
  layout: Board.Layout,
  segments: readonly Segment[],
  random: Random,
  reach: number,
): { x: number; y: number } | null {
  for (let attempt = 0; attempt < GROUND.tries; attempt += 1) {
    const x = random.range(0, layout.size);
    const y = random.range(0, layout.size);
    const free =
      layout.bases.every(
        (base) => Math.hypot(base.x - x, base.y - y) > GROUND.baseClearance,
      ) &&
      segments.every((s) => segmentGap(x, y, s) > GROUND.laneClearance + reach);
    if (free) {
      return { x, y };
    }
  }
  return null;
}

function scatter(
  layout: Board.Layout,
  biome: Biome,
  segments: readonly Segment[],
  random: Random,
): Placed[] {
  const placed: Placed[] = [];
  for (const prop of Object.values(Prop)) {
    const { low, high } = SIZE[prop];
    const count = biome.props[prop] ?? 0;
    for (let index = 0; index < count; index += 1) {
      const at = spot(layout, segments, random, high);
      if (at !== null) {
        placed.push({ ...at, prop, size: random.range(low, high) });
      }
    }
  }
  return placed.sort((a, b) => a.y - b.y);
}

export function paintGround(
  layout: Board.Layout,
  biome: Biome,
): HTMLCanvasElement {
  const size = layout.size;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size * GROUND.scale);
  canvas.height = Math.round(size * DEPTH * GROUND.scale);
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return canvas;
  }
  const paint = new Painter(ctx);
  const random = new Random(size + biome.name.length);
  ctx.scale(GROUND.scale, GROUND.scale);
  ctx.fillStyle = biome.ground;
  ctx.fillRect(0, 0, size, size * DEPTH);
  for (let index = 0; index < GROUND.dunes; index += 1) {
    paint.oval({
      x: random.range(0, size),
      y: random.range(0, size * DEPTH),
      rx: random.range(GROUND.duneMin, GROUND.duneMax),
      ry: random.range(GROUND.duneRyMin, GROUND.duneRyMax),
      fill: random.chance(HALF) ? biome.dunes[0] : biome.dunes[1],
      alpha: 0.5,
    });
  }
  const segments = lanes(layout);
  ctx.lineCap = "round";
  for (const s of segments) {
    const road = { ax: s.ax, ay: s.ay * DEPTH, bx: s.bx, by: s.by * DEPTH };
    paint.line({ ...road, color: biome.laneEdge, width: GROUND.laneEdge });
    paint.line({ ...road, color: biome.lane, width: GROUND.laneWidth });
  }
  for (let index = 0; index < GROUND.speckles; index += 1) {
    ctx.fillStyle = random.chance(HALF) ? biome.speck[0] : biome.speck[1];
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
    paint.curve({
      ax: x,
      ay: y,
      cx: x + GROUND.ridgeBend,
      cy: y - GROUND.ridgeRise,
      bx: x + GROUND.ridgeLength,
      by: y,
      color: biome.speck[0],
      width: 2,
    });
  }
  for (const item of scatter(layout, biome, segments, random)) {
    ctx.save();
    ctx.translate(item.x, item.y * DEPTH);
    if (item.prop === Prop.Crack) {
      crack(paint, biome, item.size, random);
    } else {
      ctx.scale(item.size, item.size);
      drawProp(paint, biome, item.prop, random);
    }
    ctx.restore();
  }
  return canvas;
}

function crack(
  paint: Painter,
  biome: Biome,
  size: number,
  random: Random,
): void {
  const ctx = paint.ctx;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const path = new Path2D();
  let y = 0;
  for (let step = 0; step <= SHAPE.crackSteps; step += 1) {
    const x = size * (step / SHAPE.crackSteps - HALF);
    if (step === 0) {
      path.moveTo(x, y);
    } else {
      path.lineTo(x, y);
    }
    y += random.range(-SHAPE.crackJitter, SHAPE.crackJitter) * size;
  }
  const stroke = (color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  };
  if (biome.glow !== null) {
    stroke(alpha(biome.glow, SHAPE.crackGlowAlpha), SHAPE.crackGlow);
    stroke(alpha(biome.glow, SHAPE.crackHaloAlpha), SHAPE.crackHalo);
  }
  stroke(biome.crack, SHAPE.crackWidth);
}

function drawProp(
  paint: Painter,
  biome: Biome,
  prop: Prop,
  random: Random,
): void {
  const ctx = paint.ctx;
  const [mid, light, dark] = biome.rock;
  switch (prop) {
    case Prop.Rock: {
      paint.oval({ x: 0.3, y: 0.2, rx: 1.1, ry: 0.4, fill: INK.shadow });
      paint.shape(PATH.rock, mid);
      paint.shape(PATH.rockLight, light);
      paint.shape(PATH.rockDark, dark);
      return;
    }
    case Prop.Mesa: {
      paint.oval({ x: 0.2, y: 0, rx: 1.15, ry: 0.4, fill: INK.shadow });
      paint.shape(PATH.mesa, dark);
      const band = alpha(biome.accent, SHAPE.bandAlpha);
      paint.line({
        ax: -0.93,
        ay: -0.18,
        bx: 0.93,
        by: -0.18,
        color: band,
        width: 0.04,
      });
      paint.line({
        ax: -0.87,
        ay: -0.37,
        bx: 0.87,
        by: -0.37,
        color: band,
        width: 0.04,
      });
      paint.shape(PATH.mesaShade, INK.shade);
      paint.oval({ x: 0, y: -0.55, rx: 0.8, ry: 0.22, fill: mid });
      paint.oval({
        x: -0.16,
        y: -0.58,
        rx: 0.48,
        ry: 0.11,
        fill: light,
        alpha: 0.6,
      });
      return;
    }
    case Prop.Crystal: {
      const color = CRYSTALS[random.int(CRYSTALS.length)] ?? CRYSTALS[0];
      paint.oval({ x: 0, y: 0, rx: 1, ry: 0.35, fill: INK.shadow });
      paint.light({ x: 0, y: -1, r: 2.4, color, alpha: 0.35 });
      for (let shard = 0; shard < SHAPE.crystalShards; shard += 1) {
        const lean = random.range(-SHAPE.crystalSpread, SHAPE.crystalSpread);
        const tall = random.range(1, SHAPE.crystalHeight);
        ctx.save();
        ctx.translate(random.range(-HALF, HALF), 0);
        ctx.rotate(lean);
        ctx.scale(SHAPE.crystalWidth, tall);
        paint.shape(PATH.shard, alpha(color, SHAPE.crystalAlpha));
        paint.shape(PATH.shardFacet, INK.facet);
        ctx.restore();
      }
      return;
    }
    case Prop.Cactus: {
      paint.oval({ x: 0.4, y: 0, rx: 0.8, ry: 0.25, fill: INK.shadow });
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = biome.accent;
      ctx.lineWidth = SHAPE.cactusWidth;
      ctx.stroke(new Path2D(PATH.cactus));
      ctx.strokeStyle = INK.shine;
      ctx.lineWidth = SHAPE.cactusShine;
      ctx.stroke(new Path2D(PATH.cactusShine));
      return;
    }
    case Prop.Crater: {
      paint.oval({ x: 0, y: 0, rx: 1, ry: 0.34, fill: dark, alpha: 0.6 });
      paint.oval({ x: 0.08, y: 0.05, rx: 0.78, ry: 0.25, fill: INK.pit });
      paint.outline({
        x: 0,
        y: 0,
        rx: 1,
        ry: 0.34,
        color: INK.rim,
        width: 0.08,
        start: Math.PI,
        end: TAU,
      });
      if (biome.glow !== null) {
        paint.light({ x: 0, y: 0, r: 0.7, color: biome.glow, alpha: 0.25 });
      }
      return;
    }
    case Prop.Pillar: {
      paint.oval({ x: 1, y: 0, rx: 1.8, ry: 0.5, fill: INK.pit });
      for (let column = 0; column < SHAPE.pillarCount; column += 1) {
        const x = (column - 1) * SHAPE.pillarGap;
        const tall = SHAPE.pillarHeight * random.range(SHAPE.pillarMin, 1);
        const left = String(x - SHAPE.pillarWidth);
        const right = String(x + SHAPE.pillarWidth);
        paint.shape(
          `M${left} 0 V${String(-tall)} H${right} V0 Z`,
          column === 1 ? mid : dark,
        );
        paint.oval({
          x,
          y: -tall,
          rx: SHAPE.pillarWidth,
          ry: SHAPE.pillarCap,
          fill: light,
        });
      }
      return;
    }
    case Prop.Bones: {
      ctx.strokeStyle = INK.bone;
      ctx.lineWidth = SHAPE.boneWidth;
      ctx.lineCap = "round";
      ctx.stroke(new Path2D(PATH.spine));
      for (let rib = 0; rib < SHAPE.ribs; rib += 1) {
        const x = String(-SHAPE.ribStart + rib * SHAPE.ribStep);
        ctx.stroke(new Path2D(`M${x} -0.05 q0.15 -0.55 0.35 -0.4`));
      }
      paint.oval({ x: 1.1, y: -0.15, rx: 0.3, ry: 0.22, fill: INK.skull });
      return;
    }
    case Prop.Crack: {
      return;
    }
  }
}

const PAD = {
  radius: 165,
  grow: 1.6,
  minScale: 0.5,
  ringAlpha: 0.55,
  pylons: 5,
  pylonRing: 0.92,
  pylonHeight: 26,
  pylonWidth: 4,
  blink: 2.5,
  cableReach: 0.7,
  cableAlpha: 0.35,
  bulbLift: 2,
  bulbGlow: 0.8,
  seed: 7,
  creep: 9,
  creepReach: 0.62,
  creepSpread: 0.9,
  creepMin: 0.3,
  creepMax: 0.55,
  flat: 0.43,
  wobble: 0.04,
  wobbleSpeed: 1.5,
  patches: 6,
  patchRx: 0.18,
  patchRy: 0.07,
  bubbles: 6,
  bubbleSpeed: 1.3,
  bubbleNear: 0.3,
  bubbleMin: 3,
  bubbleGrow: 5,
  bubbleAlpha: 0.35,
  pods: 4,
  podReach: 1.05,
  podSpeed: 2,
  podSwell: 0.08,
} as const;
const POD = {
  shadowY: 2,
  lift: 5,
  rx: 7,
  ry: 9,
  shineX: 2,
  shineY: 8,
  shineRx: 2.5,
  shineRy: 3,
  glow: 14,
} as const;
const PLATE = {
  step: 26,
  half: 12.5,
  rise: 8,
  edge: 0.75,
  rare: 0.33,
} as const;
const METAL = {
  base: "#3f4851",
  tile: "#454f59",
  tileLight: "#4c5761",
  rivet: "#6b7782",
  pylon: "#53606d",
  pylonDark: "#3a444e",
  cable: "#10161c",
  vignette: "rgba(0,0,0,0.1)",
  rim: "rgba(0,0,0,0.55)",
  clear: "rgba(0,0,0,0)",
  shadow: "rgba(0,0,0,0.35)",
  podShadow: "rgba(0,0,0,0.3)",
  bubble: "#ffffff",
} as const;

interface Grown {
  readonly style: Style;
  readonly owner: number;
  readonly since: number;
}

export class StyleGround {
  private readonly grown = new Map<number, Grown>();
  private plate: HTMLCanvasElement | null = null;

  public draw(
    painter: Painter,
    layout: Board.Layout,
    bases: readonly BaseView[],
  ): void {
    const time = painter.time;
    for (const [id, base] of bases.entries()) {
      const spec = layout.bases[id];
      if (spec === undefined) {
        continue;
      }
      if (base.style === null || base.owner === NEUTRAL) {
        this.grown.delete(id);
        continue;
      }
      let grown = this.grown.get(id);
      if (grown?.style !== base.style || grown.owner !== base.owner) {
        grown = { style: base.style, owner: base.owner, since: time };
        this.grown.set(id, grown);
      }
      const growth = Math.min(1, (time - grown.since) / PAD.grow);
      const ctx = painter.ctx;
      ctx.save();
      ctx.translate(spec.x, spec.y * DEPTH);
      if (base.style === Style.Gears) {
        this.gears(painter, growth, base.owner, id);
      } else {
        this.goo(painter, growth, base.owner, id);
      }
      ctx.restore();
    }
  }

  private gears(
    painter: Painter,
    growth: number,
    owner: number,
    id: number,
  ): void {
    const ctx = painter.ctx;
    const scale = PAD.minScale + (1 - PAD.minScale) * growth;
    const rx = PAD.radius * scale;
    const ry = rx * DEPTH;
    ctx.globalAlpha = growth;
    ctx.drawImage(this.metal(), -rx, -ry, rx + rx, ry + ry);
    ctx.globalAlpha = 1;
    const color = tint(owner);
    painter.outline({
      x: 0,
      y: 0,
      rx,
      ry,
      color: alpha(color.main, PAD.ringAlpha * growth),
      width: 3,
    });
    for (let pylon = 0; pylon < PAD.pylons; pylon += 1) {
      const angle = id + (pylon * TAU) / PAD.pylons;
      const x = Math.cos(angle) * rx * PAD.pylonRing;
      const y = Math.sin(angle) * ry * PAD.pylonRing;
      const top = y - PAD.pylonHeight * growth;
      const left = String(x - PAD.pylonWidth);
      const right = String(x + PAD.pylonWidth);
      painter.line({
        ax: 0,
        ay: 0,
        bx: x * PAD.cableReach,
        by: y * PAD.cableReach,
        color: alpha(METAL.cable, PAD.cableAlpha * growth),
        width: 2,
      });
      painter.oval({ x, y, rx: 6, ry: 3, fill: METAL.shadow });
      painter.shape(
        `M${left} ${String(y)} V${String(top)} H${right} V${String(y)} Z`,
        METAL.pylon,
      );
      painter.shape(
        `M${String(x)} ${String(y)} V${String(top)} H${right} V${String(y)} Z`,
        METAL.pylonDark,
      );
      const on = Math.sin(painter.time * PAD.blink + pylon + id) > 0;
      const bulb = top - PAD.bulbLift;
      painter.oval({
        x,
        y: bulb,
        rx: 2.6,
        ry: 2.6,
        fill: on ? color.glow : color.deep,
      });
      if (on) {
        painter.light({
          x,
          y: bulb,
          r: 12,
          color: color.glow,
          alpha: PAD.bulbGlow * growth,
        });
      }
    }
  }

  private metal(): HTMLCanvasElement {
    if (this.plate !== null) {
      return this.plate;
    }
    const size = PAD.radius + PAD.radius;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = Math.round(size * DEPTH);
    this.plate = canvas;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return canvas;
    }
    const painter = new Painter(ctx);
    const cx = PAD.radius;
    const cy = PAD.radius * DEPTH;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cx, cy, 0, 0, TAU);
    ctx.clip();
    ctx.fillStyle = METAL.base;
    ctx.fillRect(0, 0, size, size);
    const random = new Random(PAD.seed);
    const half = String(PLATE.half);
    const rise = String(PLATE.rise);
    const tile = `l${half} ${rise} l-${half} ${rise} l-${half} -${rise} Z`;
    for (let row = 0; row * PLATE.rise < size * DEPTH; row += 1) {
      const shift = row % (1 + 1) === 0 ? 0 : PLATE.half;
      const y = row * PLATE.rise;
      for (let column = -1; column * PLATE.step < size; column += 1) {
        const x = column * PLATE.step + shift;
        painter.shape(
          `M${String(x)} ${String(y - PLATE.rise)} ${tile}`,
          random.chance(PLATE.rare) ? METAL.tileLight : METAL.tile,
        );
        painter.oval({ x, y, rx: 1.2, ry: 0.8, fill: METAL.rivet });
      }
    }
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
    gradient.addColorStop(0, METAL.clear);
    gradient.addColorStop(PLATE.edge, METAL.vignette);
    gradient.addColorStop(1, METAL.rim);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  private goo(
    painter: Painter,
    growth: number,
    owner: number,
    id: number,
  ): void {
    const reach = PAD.radius * PAD.creepReach * growth;
    if (reach <= 1) {
      return;
    }
    const color = tint(owner);
    const time = painter.time;
    const random = new Random(id + PAD.seed);
    const at = (angle: number, distance: number): { x: number; y: number } => ({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance * DEPTH,
    });
    for (let blob = 0; blob < PAD.creep; blob += 1) {
      const place = at(
        random.range(0, TAU),
        reach * random.next() * PAD.creepSpread,
      );
      const size =
        PAD.radius * growth * random.range(PAD.creepMin, PAD.creepMax);
      const wobble = 1 + Math.sin(time * PAD.wobbleSpeed + blob) * PAD.wobble;
      painter.oval({
        ...place,
        rx: size * wobble,
        ry: size * PAD.flat * wobble,
        fill: color.deep,
        alpha: 0.55,
      });
    }
    for (let patch = 0; patch < PAD.patches; patch += 1) {
      painter.oval({
        ...at(random.range(0, TAU), reach * random.next()),
        rx: PAD.radius * PAD.patchRx * growth,
        ry: PAD.radius * PAD.patchRy * growth,
        fill: color.dark,
        alpha: 0.45,
      });
    }
    for (let bubble = 0; bubble < PAD.bubbles; bubble += 1) {
      const cycle = (time * PAD.bubbleSpeed + random.next()) % 1;
      const r = PAD.bubbleMin + cycle * PAD.bubbleGrow;
      painter.outline({
        ...at(random.range(0, TAU), reach * random.range(PAD.bubbleNear, 1)),
        rx: r,
        ry: r * DEPTH,
        color: alpha(METAL.bubble, (1 - cycle) * PAD.bubbleAlpha * growth),
        width: 1,
      });
    }
    const turn = random.range(0, TAU);
    for (let pod = 0; pod < PAD.pods; pod += 1) {
      const { x, y } = at(turn + (pod * TAU) / PAD.pods, reach * PAD.podReach);
      const swell =
        growth * (1 + Math.sin(time * PAD.podSpeed + pod) * PAD.podSwell);
      const lift = y - POD.lift * growth;
      painter.oval({
        x,
        y: y + POD.shadowY,
        rx: 9,
        ry: 4,
        fill: METAL.podShadow,
      });
      painter.oval({
        x,
        y: lift,
        rx: POD.rx * swell,
        ry: POD.ry * swell,
        fill: color.dark,
      });
      painter.oval({
        x: x - POD.shineX,
        y: y - POD.shineY * growth,
        rx: POD.shineRx * growth,
        ry: POD.shineRy * growth,
        fill: color.light,
        alpha: 0.6,
      });
      painter.light({
        x,
        y: lift,
        r: POD.glow * growth,
        color: color.glow,
        alpha: 0.35,
      });
    }
  }
}
