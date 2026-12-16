import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import type * as Round from "#/src/games/fuse-blobs/game/round.ts";
import type * as Moments from "#/src/games/fuse-blobs/view/moments.ts";
import * as Palette from "#/src/games/fuse-blobs/view/palette.ts";
import { Pen } from "#/src/games/fuse-blobs/view/pen.ts";

enum Shape {
  Dot = "dot",
  Square = "square",
  Ring = "ring",
  Text = "text",
  Puff = "puff",
  Ghost = "ghost",
  Spark = "spark",
}

interface Particle {
  shape: Shape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  grow: number;
  life: number;
  readonly lifetime: number;
  angle: number;
  readonly spin: number;
  readonly color: string;
  readonly text: string;
}

const HALF = 0.5;

const MAX_PARTICLES = 900;

const TRAUMA_DECAY_PER_SECOND = 1.6;

const MAX_SHAKE_TILES = 0.35;

const SHAKE_SPEED = 47;

const MS_PER_SECOND = 1000;

const FLASH_DECAY_PER_SECOND = 3;

const EXPLOSION_TRAUMA = 0.22;

const ELIMINATION_TRAUMA = 0.4;

const CLOSE_TRAUMA = 0.08;

const SPARKS_PER_CELL = 3;

const DEBRIS = 7;

const SPLATTER = 14;

const CONFETTI = 120;

const MATCH_CONFETTI = 220;

const LABELS: Readonly<Partial<Record<Arena.Tile, string>>> = {
  [Arena.Tile.BombUp]: "+1 bomb",
  [Arena.Tile.RangeUp]: "+1 range",
  [Arena.Tile.SpeedUp]: "+speed",
};

const LABEL_COLORS: Readonly<Partial<Record<Arena.Tile, string>>> = {
  [Arena.Tile.BombUp]: Palette.POWER_UP_COLORS.bomb,
  [Arena.Tile.RangeUp]: Palette.POWER_UP_COLORS.range,
  [Arena.Tile.SpeedUp]: Palette.POWER_UP_COLORS.speed,
};

export interface Effects {
  readonly react: (
    moments: readonly Moments.Moment[],
    round: Round.State,
    colorOf: (slot: number) => number,
    me: number | null,
  ) => void;
  readonly update: (milliseconds: number) => void;
  readonly draw: (pen: Pen, cell: number) => void;
  readonly shake: (now: number) => { x: number; y: number };
  readonly flash: () => number;
  readonly bornAt: (cell: number) => number | null;
  readonly blastStartedAt: (cell: number) => number | null;
  readonly closedAt: (cell: number) => number | null;
  readonly reset: () => void;
}

export function create(clock: () => number, calm: () => boolean): Effects {
  return new Engine(clock, calm);
}

class Engine implements Effects {
  private particles: Particle[] = [];
  private trauma = 0;
  private flashLevel = 0;
  private readonly bombs = new Map<number, number>();
  private readonly blasts = new Map<number, number>();
  private readonly closings = new Map<number, number>();

  public constructor(
    private readonly clock: () => number,
    private readonly calm: () => boolean,
  ) {}

  public reset(): void {
    this.particles = [];
    this.trauma = 0;
    this.flashLevel = 0;
    this.bombs.clear();
    this.blasts.clear();
    this.closings.clear();
  }

  public bornAt(cell: number): number | null {
    return this.bombs.get(cell) ?? null;
  }

  public blastStartedAt(cell: number): number | null {
    return this.blasts.get(cell) ?? null;
  }

  public closedAt(cell: number): number | null {
    return this.closings.get(cell) ?? null;
  }

  public flash(): number {
    return this.flashLevel;
  }

  public shake(now: number): { x: number; y: number } {
    if (this.calm()) {
      return { x: 0, y: 0 };
    }
    const amount = this.trauma * this.trauma * MAX_SHAKE_TILES;
    const t = now / MS_PER_SECOND;
    return {
      x: amount * Math.sin(t * SHAKE_SPEED),
      y: amount * Math.cos(t * SHAKE_SPEED * GOLDEN),
    };
  }

  public react(
    moments: readonly Moments.Moment[],
    round: Round.State,
    colorOf: (slot: number) => number,
    me: number | null,
  ): void {
    const now = this.clock();
    for (const moment of moments) {
      this.reactTo(moment, round, colorOf, me, now);
    }
  }

  public update(milliseconds: number): void {
    const seconds = milliseconds / MS_PER_SECOND;
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_PER_SECOND * seconds);
    this.flashLevel = Math.max(
      0,
      this.flashLevel - FLASH_DECAY_PER_SECOND * seconds,
    );
    for (const particle of this.particles) {
      particle.life -= seconds;
      particle.vy += particle.gravity * seconds;
      const keep = Math.exp(-particle.drag * seconds);
      particle.vx *= keep;
      particle.vy *= keep;
      particle.x += particle.vx * seconds;
      particle.y += particle.vy * seconds;
      particle.size += particle.grow * seconds;
      particle.angle += particle.spin * seconds;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  public draw(pen: Pen, cell: number): void {
    for (const particle of this.particles) {
      pen.alpha(Math.min(1, (particle.life / particle.lifetime) * FADE_IN));
      drawParticle(pen, particle, cell);
    }
    pen.alpha(1);
  }

  private reactTo(
    moment: Moments.Moment,
    round: Round.State,
    colorOf: (slot: number) => number,
    me: number | null,
    now: number,
  ): void {
    switch (moment.type) {
      case "round-started": {
        this.reset();
        return;
      }
      case "bomb-placed": {
        this.bombs.set(moment.cell, now);
        const { x, y } = centerOf(round.layout, moment.cell);
        this.ring(x, y, Palette.INK, RING_SMALL);
        this.puffs(x, y + HALF * HALF, PUFFS_SMALL);
        return;
      }
      case "exploded": {
        this.explode(moment, round, me);
        this.blasts.set(moment.blast.cell, now);
        return;
      }
      case "crate-broken": {
        const { x, y } = centerOf(round.layout, moment.cell);
        this.debris(x, y);
        return;
      }
      case "collected": {
        const { x, y } = centerOf(round.layout, moment.cell);
        const color = LABEL_COLORS[moment.tile] ?? Palette.INK;
        this.ring(x, y, color, RING_LARGE);
        this.sparkles(x, y, color);
        this.label(x, y, LABELS[moment.tile] ?? "", color);
        return;
      }
      case "power-up-appeared": {
        const { x, y } = centerOf(round.layout, moment.cell);
        this.sparkles(x, y, Palette.PAPER);
        return;
      }
      case "eliminated": {
        this.eliminate(moment, Palette.playerColor(colorOf(moment.slot)));
        this.addTrauma(ELIMINATION_TRAUMA);
        if (moment.slot === me) {
          this.flashLevel = 1;
        }
        return;
      }
      case "closed": {
        this.closings.set(moment.cell, now);
        const { x, y } = centerOf(round.layout, moment.cell);
        this.puffs(x, y + HALF, PUFFS_SMALL);
        this.addTrauma(CLOSE_TRAUMA);
        return;
      }
      case "round-won": {
        if (moment.slot !== null) {
          this.confetti(round, CONFETTI, colorOf(moment.slot));
        }
        return;
      }
      case "match-won": {
        this.confetti(round, MATCH_CONFETTI, colorOf(moment.slot));
        return;
      }
      case "sudden-death": {
        this.addTrauma(EXPLOSION_TRAUMA);
        return;
      }
      case "countdown":
      case "go": {
        return;
      }
    }
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private spawn(particle: Partial<Particle> & Pick<Particle, "x" | "y">): void {
    const calm = this.calm();
    if (
      this.particles.length >= MAX_PARTICLES ||
      (calm && Math.random() < HALF)
    ) {
      return;
    }
    const lifetime = particle.lifetime ?? HALF;
    this.particles.push({
      shape: Shape.Dot,
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 0,
      size: SIZE_SMALL,
      grow: 0,
      angle: 0,
      spin: 0,
      color: Palette.PAPER,
      text: "",
      ...particle,
      lifetime,
      life: lifetime,
    });
  }

  private explode(
    moment: Extract<Moments.Moment, { type: "exploded" }>,
    round: Round.State,
    me: number | null,
  ): void {
    const center = centerOf(round.layout, moment.blast.cell);
    const mine = round.players.find((player) => player.slot === me);
    const near =
      mine !== undefined &&
      Math.hypot(mine.x - center.x, mine.y - center.y) < NEAR_TILES;
    this.addTrauma(near ? EXPLOSION_TRAUMA * DOUBLE : EXPLOSION_TRAUMA);
    this.ring(center.x, center.y, Palette.FLAME_MIDDLE, RING_LARGE);
    for (const cell of moment.cells) {
      const { x, y } = centerOf(round.layout, cell);
      for (let spark = 0; spark < SPARKS_PER_CELL; spark++) {
        const angle = Math.random() * Pen.FULL_TURN;
        const speed = SPARK_SPEED * (HALF + Math.random());
        this.spawn({
          shape: Shape.Spark,
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: DRAG_STRONG,
          size: SIZE_SMALL,
          lifetime: SPARK_LIFE * (HALF + Math.random()),
          color:
            Math.random() < HALF ? Palette.FLAME_OUTER : Palette.FLAME_MIDDLE,
        });
      }
      this.puffs(x, y, 1);
    }
  }

  private eliminate(
    moment: Extract<Moments.Moment, { type: "eliminated" }>,
    color: string,
  ): void {
    for (let drop = 0; drop < SPLATTER; drop++) {
      const angle = (drop / SPLATTER) * Pen.FULL_TURN + Math.random();
      const speed = SPLAT_SPEED * (HALF + Math.random());
      this.spawn({
        shape: Shape.Dot,
        x: moment.x,
        y: moment.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - SPLAT_SPEED * HALF,
        gravity: GRAVITY,
        drag: DRAG_LIGHT,
        size: SIZE_MEDIUM * (HALF + Math.random()),
        lifetime: SPLAT_LIFE,
        color,
      });
    }
    this.spawn({
      shape: Shape.Ghost,
      x: moment.x,
      y: moment.y,
      vy: -GHOST_RISE,
      size: SIZE_GHOST,
      lifetime: GHOST_LIFE,
      color,
    });
    this.ring(moment.x, moment.y, color, RING_LARGE);
  }

  private ring(x: number, y: number, color: string, size: number): void {
    this.spawn({
      shape: Shape.Ring,
      x,
      y,
      size: size * RING_START,
      grow: size * RING_GROWTH,
      lifetime: RING_LIFE,
      color,
    });
  }

  private puffs(x: number, y: number, count: number): void {
    for (let puff = 0; puff < count; puff++) {
      this.spawn({
        shape: Shape.Puff,
        x: x + (Math.random() - HALF) * HALF,
        y: y + (Math.random() - HALF) * HALF,
        vx: (Math.random() - HALF) * PUFF_SPEED,
        vy: -Math.random() * PUFF_SPEED,
        drag: DRAG_LIGHT,
        size: SIZE_MEDIUM,
        grow: SIZE_MEDIUM,
        lifetime: PUFF_LIFE,
        color: Palette.PAPER,
      });
    }
  }

  private debris(x: number, y: number): void {
    for (let piece = 0; piece < DEBRIS; piece++) {
      const angle = -Math.random() * Math.PI;
      const speed = DEBRIS_SPEED * (HALF + Math.random());
      this.spawn({
        shape: Shape.Square,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: GRAVITY,
        drag: DRAG_LIGHT,
        size: SIZE_MEDIUM * (HALF + Math.random()),
        spin: (Math.random() - HALF) * SPIN,
        lifetime: DEBRIS_LIFE,
        color: Math.random() < HALF ? Palette.CRATE_TOP : Palette.CRATE_LIP,
      });
    }
  }

  private sparkles(x: number, y: number, color: string): void {
    for (let sparkle = 0; sparkle < SPARKLES; sparkle++) {
      const angle = (sparkle / SPARKLES) * Pen.FULL_TURN;
      this.spawn({
        shape: Shape.Spark,
        x,
        y,
        vx: Math.cos(angle) * SPARKLE_SPEED,
        vy: Math.sin(angle) * SPARKLE_SPEED,
        drag: DRAG_STRONG,
        size: SIZE_SMALL,
        lifetime: SPARK_LIFE,
        color,
      });
    }
  }

  private label(x: number, y: number, text: string, color: string): void {
    this.spawn({
      shape: Shape.Text,
      x,
      y: y - HALF,
      vy: -LABEL_RISE,
      drag: DRAG_LIGHT,
      size: SIZE_TEXT,
      lifetime: LABEL_LIFE,
      color,
      text,
    });
  }

  private confetti(round: Round.State, amount: number, color: number): void {
    const colors = [Palette.playerColor(color), ...Palette.PLAYER_COLORS];
    for (let piece = 0; piece < amount; piece++) {
      this.spawn({
        shape: Shape.Square,
        x: Math.random() * round.layout.cols,
        y: -Math.random() * round.layout.rows * HALF,
        vx: (Math.random() - HALF) * CONFETTI_DRIFT,
        vy: CONFETTI_FALL * (HALF + Math.random()),
        gravity: CONFETTI_GRAVITY,
        drag: DRAG_LIGHT,
        size: SIZE_SMALL * (1 + Math.random()),
        spin: (Math.random() - HALF) * SPIN,
        lifetime: CONFETTI_LIFE * (HALF + Math.random()),
        color: colors[piece % colors.length] ?? Palette.INK,
      });
    }
  }
}

const GOLDEN = 1.618;

const FADE_IN = 3;

const NEAR_TILES = 3;

const RING_SMALL = 0.5;

const RING_LARGE = 1;

const RING_START = 0.3;

const RING_GROWTH = 2.4;

const RING_LIFE = 0.4;

const PUFFS_SMALL = 3;

const PUFF_SPEED = 0.8;

const PUFF_LIFE = 0.7;

const SPARK_SPEED = 4;

const SPARK_LIFE = 0.45;

const SPARKLES = 8;

const SPARKLE_SPEED = 3;

const SPLAT_SPEED = 5;

const SPLAT_LIFE = 0.9;

const DEBRIS_SPEED = 4.5;

const DEBRIS_LIFE = 0.8;

const GHOST_RISE = 1.2;

const GHOST_LIFE = 1.6;

const LABEL_RISE = 1.4;

const LABEL_LIFE = 1.1;

const GRAVITY = 14;

const DRAG_LIGHT = 1.5;

const DRAG_STRONG = 5;

const SPIN = 18;

const SIZE_SMALL = 0.08;

const SIZE_MEDIUM = 0.16;

const SIZE_GHOST = 0.42;

const SIZE_TEXT = 0.36;

const CONFETTI_DRIFT = 3;

const CONFETTI_FALL = 3;

const CONFETTI_GRAVITY = 3;

const CONFETTI_LIFE = 3.2;

const LINE_WIDTH = 0.06;

const SPARK_STRETCH = 0.05;

const GHOST_SWAY = 4;

const GHOST_EYE = 0.12;

const GHOST_EYE_SIZE = 0.07;

const GHOST_HEM = 0.85;

const GHOST_WAVES = 3;

const DOUBLE = 2;

function centerOf(
  layout: Arena.Layout,
  cell: number,
): { x: number; y: number } {
  return {
    x: Arena.columnOf(layout, cell) + HALF,
    y: Arena.rowOf(layout, cell) + HALF,
  };
}

function drawParticle(pen: Pen, particle: Particle, cell: number): void {
  const x = particle.x * cell;
  const y = particle.y * cell;
  const size = Math.max(0, particle.size * cell);
  switch (particle.shape) {
    case Shape.Dot:
    case Shape.Puff: {
      pen.circle(x, y, size, particle.color);
      return;
    }
    case Shape.Square: {
      pen.save();
      pen.translate(x, y);
      pen.rotate(particle.angle);
      pen.rect(-size, -size * HALF, size * DOUBLE, size, particle.color);
      pen.restore();
      return;
    }
    case Shape.Ring: {
      pen.ring(x, y, size, particle.color, LINE_WIDTH * cell);
      return;
    }
    case Shape.Spark: {
      pen.line(
        [
          [x, y],
          [
            x - particle.vx * SPARK_STRETCH * cell,
            y - particle.vy * SPARK_STRETCH * cell,
          ],
        ],
        particle.color,
        size,
      );
      return;
    }
    case Shape.Text: {
      pen.text(particle.text, x, y, size, particle.color, Palette.PAPER);
      return;
    }
    case Shape.Ghost: {
      drawGhost(pen, particle, x, y, size);
      return;
    }
  }
}

function drawGhost(
  pen: Pen,
  particle: Particle,
  x: number,
  y: number,
  size: number,
): void {
  const sway = Math.sin(particle.life * GHOST_SWAY) * size * HALF * HALF;
  const hem = size * GHOST_HEM;
  const wave = (size * DOUBLE) / GHOST_WAVES;
  pen.save();
  pen.translate(x + sway, y);
  pen.shape(Palette.PAPER, (path) => {
    path.arc(0, 0, size, Math.PI, 0);
    path.lineTo(size, hem);
    for (let step = 0; step < GHOST_WAVES; step++) {
      const right = size - wave * step;
      path.quadraticCurveTo(
        right - wave * HALF,
        hem - wave * HALF,
        right - wave,
        hem,
      );
    }
  });
  for (const side of [-1, 1]) {
    pen.circle(
      side * size * GHOST_EYE * DOUBLE,
      -size * GHOST_EYE,
      size * GHOST_EYE_SIZE * DOUBLE,
      particle.color,
    );
  }
  pen.restore();
}
