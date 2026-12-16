import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Match from "#/src/games/fuse-blobs/game/match.ts";
import * as Round from "#/src/games/fuse-blobs/game/round.ts";
import type * as Session from "#/src/games/fuse-blobs/session/session.ts";
import * as Effects from "#/src/games/fuse-blobs/view/effects.ts";
import * as Moments from "#/src/games/fuse-blobs/view/moments.ts";
import * as Palette from "#/src/games/fuse-blobs/view/palette.ts";
import { Pen } from "#/src/games/fuse-blobs/view/pen.ts";

export interface Insets {
  readonly top: number;
  readonly bottom: number;
  readonly sides: number;
}

export interface Renderer {
  readonly frame: (
    view: Session.View | null,
    now: number,
    colorOf: (slot: number) => number,
  ) => readonly Moments.Moment[];
  readonly resize: () => void;
}

export interface Options {
  readonly calm: () => boolean;
  readonly insets: () => Insets;
}

const HALF = 0.5;

const QUARTER = 0.25;

const DOUBLE = 2;

const MAX_PIXEL_RATIO = 2;

const MS_PER_SECOND = 1000;

const MAX_FRAME_MS = 50;

const BLOB_RADIUS = 0.36;

const BOMB_RADIUS = 0.3;

const POWER_UP_RADIUS = 0.3;

const BLAST_MS = (Round.BLAST_TICKS * MS_PER_SECOND) / Round.TICK_RATE;

const POP_MS = 220;

const DROP_MS = 260;

const WARNING_TICKS = Round.TICK_RATE * DOUBLE;

const YOU_MARKER_TICKS = Round.TICK_RATE * DOUBLE;

const SPRING_STIFFNESS = 260;

const SPRING_DAMPING = 14;

const START_SQUASH = 0.28;

const STOP_SQUASH = -0.22;

const BOB_SPEED = 16;

const IDLE_SPEED = 3;

const BLINK_EVERY_S = 3.4;

const BLINK_S = 0.12;

const MOVING_THRESHOLD = 0.004;

const ATTRACT_BLOBS = 7;

interface Motion {
  x: number;
  y: number;
  squash: number;
  velocity: number;
  moving: boolean;
  phase: number;
}

interface Metrics {
  readonly cell: number;
  readonly x: number;
  readonly y: number;
}

export function create(canvas: HTMLCanvasElement, options: Options): Renderer {
  return new CanvasRenderer(canvas, options);
}

class CanvasRenderer implements Renderer {
  private readonly pen: Pen;
  private readonly staticCanvas = document.createElement("canvas");
  private readonly staticPen: Pen;
  private staticKey = "";
  private width = 0;
  private height = 0;
  private ratio = 1;
  private lastNow: number | null = null;
  private lastView: Session.View | null = null;
  private readonly motions = new Map<number, Motion>();
  private readonly effects: Effects.Effects;
  private now = 0;

  public constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: Options,
  ) {
    this.pen = new Pen(contextOf(canvas));
    this.staticPen = new Pen(contextOf(this.staticCanvas));
    this.effects = Effects.create(() => this.now, options.calm);
    this.resize();
  }

  public resize(): void {
    this.ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.ratio);
    this.canvas.height = Math.round(this.height * this.ratio);
    this.staticKey = "";
  }

  public frame(
    view: Session.View | null,
    now: number,
    colorOf: (slot: number) => number,
  ): readonly Moments.Moment[] {
    const elapsed = Math.min(MAX_FRAME_MS, now - (this.lastNow ?? now));
    this.lastNow = now;
    this.now = now;
    this.pen.reset(this.ratio);
    this.pen.fillAll(Palette.BACKGROUND, this.width, this.height);
    if (view === null) {
      this.lastView = null;
      this.attract(now);
      return [];
    }
    const moments = Moments.between(this.lastView, view);
    this.lastView = view;
    this.effects.react(moments, view.round, colorOf, view.me);
    this.effects.update(elapsed);
    this.updateMotions(view.round, elapsed);
    this.drawArena(view, colorOf);
    return moments;
  }

  private metrics(layout: Arena.Layout): Metrics {
    const insets = this.options.insets();
    const availableWidth = this.width - insets.sides * DOUBLE;
    const availableHeight = this.height - insets.top - insets.bottom;
    const cell = Math.max(
      1,
      Math.floor(
        Math.min(availableWidth / layout.cols, availableHeight / layout.rows),
      ),
    );
    return {
      cell,
      x: Math.round((this.width - cell * layout.cols) * HALF),
      y: Math.round(insets.top + (availableHeight - cell * layout.rows) * HALF),
    };
  }

  private drawArena(
    view: Session.View,
    colorOf: (slot: number) => number,
  ): void {
    const round = view.round;
    const metrics = this.metrics(round.layout);
    const { cell } = metrics;
    this.refreshStatic(round, metrics);
    const shake = this.effects.shake(this.now);
    this.pen.save();
    this.pen.translate(metrics.x + shake.x * cell, metrics.y + shake.y * cell);
    this.pen.image(
      this.staticCanvas,
      -cell * HALF,
      -cell * HALF,
      this.staticCanvas.width / this.ratio,
      this.staticCanvas.height / this.ratio,
    );
    this.drawFallingBlocks(round, cell);
    this.drawPortals(round, cell);
    this.drawWarning(round, cell);
    this.drawPowerUps(round, cell);
    this.drawBombs(round, view.pendingBombs, cell);
    this.drawBlasts(round, cell);
    this.drawPlayers(view, cell, colorOf);
    this.effects.draw(this.pen, cell);
    this.drawYouMarker(view, cell);
    this.pen.restore();
    const flash = this.effects.flash();
    if (flash > 0) {
      this.pen.alpha(flash * HALF);
      this.pen.fillAll(Palette.PAPER, this.width, this.height);
      this.pen.alpha(1);
    }
  }

  private refreshStatic(round: Round.State, metrics: Metrics): void {
    const recent = new Set(
      round.layout.closingOrder
        .slice(Math.max(0, round.closed - DOUBLE), round.closed)
        .filter((cell) => this.isDropping(cell)),
    );
    const key = [
      round.layout.id,
      round.layout.cols,
      metrics.cell,
      round.tiles.join(""),
      [...recent].join(","),
    ].join("|");
    if (key === this.staticKey) {
      return;
    }
    this.staticKey = key;
    const { cell } = metrics;
    const padding = cell;
    this.staticCanvas.width = Math.round(
      (round.layout.cols * cell + padding) * this.ratio,
    );
    this.staticCanvas.height = Math.round(
      (round.layout.rows * cell + padding) * this.ratio,
    );
    const pen = this.staticPen;
    pen.reset(this.ratio);
    pen.translate(cell * HALF, cell * HALF);
    round.tiles.forEach((tile, index) => {
      const x = Arena.columnOf(round.layout, index);
      const y = Arena.rowOf(round.layout, index);
      drawFloor(pen, x, y, cell, round.layout.ice[index] === true);
      if (tile === Arena.Tile.Wall && !recent.has(index)) {
        drawWall(pen, x, y, cell, isBorder(round.layout, x, y));
      }
      if (tile === Arena.Tile.Crate) {
        drawCrate(pen, x, y, cell);
      }
    });
  }

  private isDropping(cell: number): boolean {
    const at = this.effects.closedAt(cell);
    return at !== null && this.now - at < DROP_MS;
  }

  private drawFallingBlocks(round: Round.State, cell: number): void {
    for (const index of round.layout.closingOrder.slice(0, round.closed)) {
      const at = this.effects.closedAt(index);
      if (at === null || this.now - at >= DROP_MS) {
        continue;
      }
      const progress = (this.now - at) / DROP_MS;
      const lift = (1 - progress) * (1 - progress) * cell * DOUBLE;
      const x = Arena.columnOf(round.layout, index);
      const y = Arena.rowOf(round.layout, index);
      this.pen.alpha(Math.min(1, progress * DOUBLE));
      this.pen.save();
      this.pen.translate(0, -lift);
      drawWall(this.pen, x, y, cell, false);
      this.pen.restore();
      this.pen.alpha(1);
    }
  }

  private drawPortals(round: Round.State, cell: number): void {
    const seen = new Set<number>();
    let pair = 0;
    for (const [from, to] of round.layout.portals) {
      if (seen.has(from)) {
        continue;
      }
      seen.add(from);
      seen.add(to);
      const color =
        Palette.PORTAL_COLORS[pair % Palette.PORTAL_COLORS.length] ??
        Palette.INK;
      pair += 1;
      for (const index of [from, to]) {
        this.drawPortal(round, index, cell, color);
      }
    }
  }

  private drawPortal(
    round: Round.State,
    index: number,
    cell: number,
    color: string,
  ): void {
    const { x, y } = centerOf(round.layout, index, cell);
    const spin = (this.now / MS_PER_SECOND) * Math.PI;
    this.pen.ellipse(
      x,
      y,
      cell * PORTAL_OUTER,
      cell * PORTAL_OUTER * PORTAL_TILT,
      color,
    );
    this.pen.ellipse(
      x,
      y,
      cell * PORTAL_INNER,
      cell * PORTAL_INNER * PORTAL_TILT,
      Palette.PAPER,
    );
    for (let arc = 0; arc < PORTAL_ARCS; arc++) {
      const start = spin + (arc * Pen.FULL_TURN) / PORTAL_ARCS;
      this.pen.save();
      this.pen.translate(x, y);
      this.pen.scale(1, PORTAL_TILT);
      this.pen.ring(
        0,
        0,
        cell * PORTAL_SWIRL,
        color,
        cell * LINE,
        start,
        start + 1,
      );
      this.pen.restore();
    }
  }

  private drawWarning(round: Round.State, cell: number): void {
    const next = Round.nextClosingCell(round);
    const until = Round.ticksUntilClosing(round);
    if (next === null || until > WARNING_TICKS) {
      return;
    }
    const pulse = HALF + HALF * Math.sin(this.now / WARNING_PULSE_MS);
    const x = Arena.columnOf(round.layout, next);
    const y = Arena.rowOf(round.layout, next);
    this.pen.alpha(pulse);
    this.pen.roundRect(
      x * cell + cell * PAD,
      y * cell + cell * PAD,
      cell * (1 - PAD * DOUBLE),
      cell * (1 - PAD * DOUBLE),
      cell * CORNER,
      Palette.DANGER,
    );
    this.pen.alpha(1);
  }

  private drawPowerUps(round: Round.State, cell: number): void {
    const t = this.now / MS_PER_SECOND;
    round.tiles.forEach((tile, index) => {
      if (!Arena.isPowerUp(tile)) {
        return;
      }
      const center = centerOf(round.layout, index, cell);
      const bob = Math.sin(t * POWER_UP_BOB + index) * cell * BOB_HEIGHT;
      const radius = cell * POWER_UP_RADIUS;
      this.pen.ellipse(
        center.x,
        center.y + radius * SHADOW_DROP,
        radius * SHADOW_WIDTH,
        radius * SHADOW_HEIGHT,
        Palette.SHADOW,
      );
      const top = center.y - bob;
      this.pen.roundRect(
        center.x - radius,
        top - radius,
        radius * DOUBLE,
        radius * DOUBLE,
        radius * HALF,
        Palette.PAPER,
      );
      drawPowerUpIcon(this.pen, tile, center.x, top, radius * ICON_SCALE);
    });
  }

  private drawBombs(
    round: Round.State,
    pending: readonly number[],
    cell: number,
  ): void {
    for (const bomb of round.bombs) {
      this.drawBomb(round, bomb.cell, bomb.fuse, cell, 1);
    }
    for (const index of pending) {
      this.drawBomb(round, index, Round.FUSE_TICKS, cell, PENDING_ALPHA);
    }
  }

  private drawBomb(
    round: Round.State,
    index: number,
    fuse: number,
    cell: number,
    alpha: number,
  ): void {
    const center = centerOf(round.layout, index, cell);
    const born = this.effects.bornAt(index);
    const age = born === null ? POP_MS : this.now - born;
    const pop = age < POP_MS ? easeOutBack(age / POP_MS) : 1;
    const urgency = 1 - fuse / Round.FUSE_TICKS;
    const pulse =
      1 +
      Math.sin(
        (this.now / MS_PER_SECOND) * (BOMB_PULSE + urgency * BOMB_PULSE_URGENT),
      ) *
        (BOMB_SWELL + urgency * BOMB_SWELL);
    const radius = cell * BOMB_RADIUS * pop * pulse;
    this.pen.alpha(alpha);
    this.pen.ellipse(
      center.x,
      center.y + radius * SHADOW_DROP,
      radius * SHADOW_WIDTH,
      radius * SHADOW_HEIGHT,
      Palette.SHADOW,
    );
    const hot = fuse < HOT_FUSE && Math.sin(this.now / HOT_BLINK_MS) > 0;
    this.pen.circle(center.x, center.y, radius, hot ? BOMB_HOT : Palette.INK);
    this.pen.ellipse(
      center.x - radius * HIGHLIGHT_OFFSET,
      center.y - radius * HIGHLIGHT_OFFSET,
      radius * HIGHLIGHT_WIDTH,
      radius * HIGHLIGHT_HEIGHT,
      Palette.HIGHLIGHT,
      -HIGHLIGHT_TILT,
    );
    const tipX = center.x + radius * FUSE_TIP_X;
    const tipY = center.y - radius * FUSE_TIP_Y;
    this.pen.curve(
      [center.x + radius * FUSE_BASE_X, center.y - radius * FUSE_BASE_Y],
      [center.x + radius * FUSE_BEND_X, center.y - radius * FUSE_BEND_Y],
      [tipX, tipY],
      Palette.WALL_LIP,
      cell * LINE,
    );
    const spark = cell * (SPARK_MIN + Math.random() * SPARK_VARIANCE);
    this.pen.circle(tipX, tipY, spark, Palette.FLAME_MIDDLE);
    this.pen.circle(tipX, tipY, spark * HALF, Palette.PAPER);
    this.pen.alpha(1);
  }

  private drawBlasts(round: Round.State, cell: number): void {
    for (const blast of round.blasts) {
      const started = this.effects.blastStartedAt(blast.cell);
      const progress =
        started === null
          ? 1 - blast.ttl / Round.BLAST_TICKS
          : Math.min(1, (this.now - started) / BLAST_MS);
      const grow = Math.min(1, progress / BLAST_GROW);
      const shrink = Math.min(1, (1 - progress) / BLAST_SHRINK);
      const scale =
        Math.max(0, Math.min(grow, shrink)) *
        (1 + Math.sin(this.now / FLICKER_MS) * FLICKER);
      const center = centerOf(round.layout, blast.cell, cell);
      for (const [color, width] of BLAST_LAYERS) {
        const thickness = cell * width * scale;
        Arena.DIRECTIONS.forEach((direction, index) => {
          const length = blast.arms[index] ?? 0;
          const { dx, dy } = Arena.offsetOf(direction);
          this.pen.line(
            [
              [center.x, center.y],
              [
                center.x + dx * length * cell * grow,
                center.y + dy * length * cell * grow,
              ],
            ],
            color,
            thickness,
          );
        });
        this.pen.circle(center.x, center.y, thickness * BLAST_CORE, color);
      }
    }
  }

  private updateMotions(round: Round.State, elapsed: number): void {
    const seconds = elapsed / MS_PER_SECOND;
    for (const player of round.players) {
      const motion = this.motions.get(player.slot) ?? {
        x: player.x,
        y: player.y,
        squash: 0,
        velocity: 0,
        moving: false,
        phase: player.slot,
      };
      const travelled = Math.hypot(player.x - motion.x, player.y - motion.y);
      const moving = travelled > MOVING_THRESHOLD && travelled < 1;
      if (moving !== motion.moving) {
        motion.velocity += moving
          ? START_SQUASH * SPRING_DAMPING
          : STOP_SQUASH * SPRING_DAMPING;
      }
      motion.moving = moving;
      motion.phase += seconds * (moving ? BOB_SPEED : IDLE_SPEED);
      const acceleration =
        -SPRING_STIFFNESS * motion.squash - SPRING_DAMPING * motion.velocity;
      motion.velocity += acceleration * seconds;
      motion.squash += motion.velocity * seconds;
      motion.x = player.x;
      motion.y = player.y;
      this.motions.set(player.slot, motion);
    }
  }

  private drawPlayers(
    view: Session.View,
    cell: number,
    colorOf: (slot: number) => number,
  ): void {
    const celebrating =
      view.phase === Match.Phase.RoundOver ||
      view.phase === Match.Phase.MatchOver;
    const players = view.round.players
      .filter((player) => player.alive)
      .sort((a, b) => a.y - b.y);
    for (const player of players) {
      const motion = this.motions.get(player.slot);
      const jump =
        celebrating && player.slot === view.roundWinner
          ? Math.abs(Math.sin(this.now / CELEBRATE_MS)) *
            cell *
            CELEBRATE_HEIGHT
          : 0;
      drawBlob(
        this.pen,
        player,
        cell,
        colorOf(player.slot),
        motion,
        this.now,
        jump,
      );
    }
  }

  private drawYouMarker(view: Session.View, cell: number): void {
    const showing =
      view.phase === Match.Phase.Countdown ||
      (view.phase === Match.Phase.Playing && view.phaseTick < YOU_MARKER_TICKS);
    const me = view.round.players.find((player) => player.slot === view.me);
    if (!showing || !me?.alive) {
      return;
    }
    const bounce =
      Math.abs(Math.sin(this.now / MARKER_BOUNCE_MS)) * cell * MARKER_HOP;
    const x = me.x * cell;
    const y = (me.y - MARKER_RAISE) * cell - bounce;
    this.pen.text("YOU", x, y, cell * MARKER_TEXT, Palette.INK, Palette.PAPER);
    this.pen.shape(Palette.INK, (path) => {
      path.moveTo(x - cell * MARKER_ARROW, y + cell * MARKER_ARROW_TOP);
      path.lineTo(x + cell * MARKER_ARROW, y + cell * MARKER_ARROW_TOP);
      path.lineTo(x, y + cell * MARKER_ARROW_TIP);
    });
  }

  private attract(now: number): void {
    const t = now / MS_PER_SECOND;
    const cell = Math.max(this.width, this.height) / ATTRACT_SCALE;
    this.pen.alpha(ATTRACT_ALPHA);
    for (let blob = 0; blob < ATTRACT_BLOBS; blob++) {
      const x =
        ((blob * ATTRACT_SPREAD_X + t * ATTRACT_DRIFT * (1 + (blob % DOUBLE))) %
          (this.width + cell * DOUBLE)) -
        cell;
      const y =
        this.height * ((blob * ATTRACT_SPREAD_Y) % 1) +
        Math.sin(t + blob) * cell * HALF;
      drawBlob(
        this.pen,
        { slot: blob, x: x / cell, y: y / cell, facing: Arena.Direction.Right },
        cell,
        blob % Palette.PLAYER_COLORS.length,
        {
          x: 0,
          y: 0,
          squash: Math.sin(t * IDLE_SPEED + blob) * ATTRACT_SQUASH,
          velocity: 0,
          moving: true,
          phase: t * BOB_SPEED * HALF + blob,
        },
        now,
        0,
      );
    }
    this.pen.alpha(1);
  }
}

const PORTAL_OUTER = 0.38;

const PORTAL_INNER = 0.26;

const PORTAL_SWIRL = 0.32;

const PORTAL_TILT = 0.7;

const PORTAL_ARCS = 3;

const LINE = 0.06;

const PAD = 0.06;

const CORNER = 0.22;

const WARNING_PULSE_MS = 90;

const POWER_UP_BOB = 3;

const BOB_HEIGHT = 0.05;

const SHADOW_DROP = 0.95;

const SHADOW_WIDTH = 0.85;

const SHADOW_HEIGHT = 0.25;

const ICON_SCALE = 0.72;

const PENDING_ALPHA = 0.6;

const BOMB_PULSE = 8;

const BOMB_PULSE_URGENT = 22;

const BOMB_SWELL = 0.05;

const HOT_FUSE = 18;

const HOT_BLINK_MS = 45;

const BOMB_HOT = "#d9455c";

const HIGHLIGHT_OFFSET = 0.35;

const HIGHLIGHT_WIDTH = 0.25;

const HIGHLIGHT_HEIGHT = 0.15;

const HIGHLIGHT_TILT = 0.7;

const FUSE_BASE_X = 0.4;

const FUSE_BASE_Y = 0.8;

const FUSE_BEND_X = 0.9;

const FUSE_BEND_Y = 1.4;

const FUSE_TIP_X = 0.6;

const FUSE_TIP_Y = 1.6;

const SPARK_MIN = 0.07;

const SPARK_VARIANCE = 0.05;

const BLAST_GROW = 0.12;

const BLAST_SHRINK = 0.4;

const FLICKER_MS = 30;

const FLICKER = 0.05;

const BLAST_CORE = 0.62;

const FLAME_OUTER_WIDTH = 0.78;

const FLAME_MIDDLE_WIDTH = 0.5;

const FLAME_CORE_WIDTH = 0.24;

const BLAST_LAYERS: readonly (readonly [string, number])[] = [
  [Palette.FLAME_OUTER, FLAME_OUTER_WIDTH],
  [Palette.FLAME_MIDDLE, FLAME_MIDDLE_WIDTH],
  [Palette.FLAME_CORE, FLAME_CORE_WIDTH],
];

const CELEBRATE_MS = 110;

const CELEBRATE_HEIGHT = 0.3;

const MARKER_BOUNCE_MS = 160;

const MARKER_HOP = 0.12;

const MARKER_RAISE = 1.05;

const MARKER_TEXT = 0.36;

const MARKER_ARROW = 0.1;

const MARKER_ARROW_TOP = 0.2;

const MARKER_ARROW_TIP = 0.32;

const ATTRACT_SCALE = 14;

const ATTRACT_ALPHA = 0.5;

const ATTRACT_SPREAD_X = 211;

const ATTRACT_SPREAD_Y = 0.37;

const ATTRACT_DRIFT = 26;

const ATTRACT_SQUASH = 0.06;

const EYE_SPACING = 0.32;

const EYE_HEIGHT = 1;

const EYE_WIDTH = 0.2;

const EYE_TALL = 0.24;

const PUPIL_WIDTH = 0.1;

const PUPIL_TALL = 0.13;

const PUPIL_REACH = 1.6;

const LOOK_X = 0.25;

const LOOK_Y = 0.15;

const CHEEK_SPACING = 0.62;

const CHEEK_HEIGHT = 0.72;

const CHEEK_WIDTH = 0.13;

const CHEEK_TALL = 0.08;

const BODY_HEIGHT = 0.9;

const BODY_TALL = 0.92;

const BELLY_HEIGHT = 0.55;

const BELLY_WIDTH = 0.8;

const BELLY_TALL = 0.45;

const SHINE_X = 0.4;

const SHINE_Y = 1.35;

const SHINE_WIDTH = 0.22;

const SHINE_TALL = 0.12;

const SHINE_TILT = 0.5;

const BOB_LIFT = 0.07;

const BLINK_TALL = 0.15;

const BLOB_SHADOW_WIDTH = 0.9;

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("Canvas 2D is not available");
  }
  return context;
}

function centerOf(
  layout: Arena.Layout,
  index: number,
  cell: number,
): { x: number; y: number } {
  return {
    x: (Arena.columnOf(layout, index) + HALF) * cell,
    y: (Arena.rowOf(layout, index) + HALF) * cell,
  };
}

function isBorder(layout: Arena.Layout, x: number, y: number): boolean {
  return x === 0 || y === 0 || x === layout.cols - 1 || y === layout.rows - 1;
}

function easeOutBack(t: number): number {
  const overshoot = 1.7;
  const shifted = t - 1;
  return (
    1 +
    (overshoot + 1) * shifted ** DOUBLE * shifted +
    overshoot * shifted ** DOUBLE
  );
}

function drawFloor(
  pen: Pen,
  x: number,
  y: number,
  cell: number,
  ice: boolean,
): void {
  pen.rect(
    x * cell,
    y * cell,
    cell,
    cell,
    (x + y) % DOUBLE === 0 ? Palette.FLOOR_LIGHT : Palette.FLOOR_DARK,
  );
  if (!ice) {
    return;
  }
  pen.roundRect(
    x * cell + 1,
    y * cell + 1,
    cell - DOUBLE,
    cell - DOUBLE,
    cell * CORNER * HALF,
    Palette.ICE,
  );
  pen.line(
    [
      [x * cell + cell * QUARTER, y * cell + cell * (1 - QUARTER)],
      [x * cell + cell * (1 - QUARTER), y * cell + cell * QUARTER],
    ],
    Palette.ICE_SHINE,
    cell * LINE,
  );
}

function drawWall(
  pen: Pen,
  x: number,
  y: number,
  cell: number,
  border: boolean,
): void {
  const pad = cell * PAD;
  const lip = cell * WALL_LIP_HEIGHT;
  pen.roundRect(
    x * cell + pad,
    y * cell + pad + lip,
    cell - pad * DOUBLE,
    cell - pad * DOUBLE - lip * HALF,
    cell * CORNER,
    border ? Palette.BORDER_LIP : Palette.WALL_LIP,
  );
  pen.roundRect(
    x * cell + pad,
    y * cell + pad,
    cell - pad * DOUBLE,
    cell - pad * DOUBLE - lip,
    cell * CORNER,
    border ? Palette.BORDER_TOP : Palette.WALL_TOP,
  );
  pen.roundRect(
    x * cell + cell * WALL_SHINE_X,
    y * cell + cell * WALL_SHINE_Y,
    cell * WALL_SHINE_WIDTH,
    cell * WALL_SHINE_HEIGHT,
    cell * WALL_SHINE_HEIGHT * HALF,
    Palette.HIGHLIGHT,
  );
}

const WALL_LIP_HEIGHT = 0.08;

const WALL_SHINE_X = 0.2;

const WALL_SHINE_Y = 0.16;

const WALL_SHINE_WIDTH = 0.3;

const WALL_SHINE_HEIGHT = 0.1;

const CRATE_PAD = 0.1;

const CRATE_LIP = 0.05;

const CRATE_PLANK_TOP = 0.3;

const CRATE_PLANK_BOTTOM = 0.52;

const CRATE_PLANK_START = 0.15;

const CRATE_PLANK_END = 0.65;

const CRATE_SHADOW = 0.1;

function drawCrate(pen: Pen, x: number, y: number, cell: number): void {
  const pad = cell * CRATE_PAD;
  const size = cell - pad * DOUBLE;
  const left = x * cell + pad;
  const top = y * cell + pad;
  pen.roundRect(
    left,
    top + cell * CRATE_SHADOW,
    size,
    size,
    cell * CORNER * HALF,
    Palette.SHADOW,
  );
  pen.roundRect(
    left,
    top + cell * CRATE_LIP,
    size,
    size,
    cell * CORNER * HALF,
    Palette.CRATE_LIP,
  );
  pen.roundRect(
    left,
    top,
    size,
    size - cell * CRATE_LIP,
    cell * CORNER * HALF,
    Palette.CRATE_TOP,
  );
  for (const plank of [CRATE_PLANK_TOP, CRATE_PLANK_BOTTOM]) {
    pen.line(
      [
        [left + cell * CRATE_PLANK_START, top + cell * plank],
        [left + cell * CRATE_PLANK_END, top + cell * plank],
      ],
      Palette.CRATE_LINE,
      cell * CRATE_LIP,
    );
  }
}

const ICON_BOMB = 0.62;

const ICON_FUSE = 0.35;

const ICON_FUSE_END = 0.75;

const ICON_LINE = 0.28;

const ICON_CHEVRON = 0.3;

const ICON_CHEVRON_BACK = -0.45;

const ICON_CHEVRON_FRONT = 0.25;

const ICON_CHEVRONS: readonly number[] = [
  ICON_CHEVRON_BACK,
  ICON_CHEVRON_FRONT,
];

const ICON_CHEVRON_HEIGHT = 0.65;

function drawPowerUpIcon(
  pen: Pen,
  tile: Arena.Tile,
  x: number,
  y: number,
  size: number,
): void {
  const width = size * ICON_LINE;
  switch (tile) {
    case Arena.Tile.BombUp: {
      pen.circle(
        x,
        y + size * QUARTER * HALF,
        size * ICON_BOMB,
        Palette.POWER_UP_COLORS.bomb,
      );
      pen.line(
        [
          [x + size * ICON_FUSE, y - size * ICON_FUSE],
          [x + size * ICON_FUSE_END, y - size * ICON_FUSE_END],
        ],
        Palette.POWER_UP_COLORS.bomb,
        width,
      );
      return;
    }
    case Arena.Tile.RangeUp: {
      pen.line(
        [
          [x - size, y],
          [x + size, y],
        ],
        Palette.POWER_UP_COLORS.range,
        width,
      );
      pen.line(
        [
          [x, y - size],
          [x, y + size],
        ],
        Palette.POWER_UP_COLORS.range,
        width,
      );
      return;
    }
    case Arena.Tile.SpeedUp: {
      for (const offset of ICON_CHEVRONS) {
        const left = x + offset * size;
        pen.line(
          [
            [left - size * ICON_CHEVRON, y - size * ICON_CHEVRON_HEIGHT],
            [left + size * ICON_CHEVRON, y],
            [left - size * ICON_CHEVRON, y + size * ICON_CHEVRON_HEIGHT],
          ],
          Palette.POWER_UP_COLORS.speed,
          width,
        );
      }
      return;
    }
    case Arena.Tile.Floor:
    case Arena.Tile.Wall:
    case Arena.Tile.Crate: {
      return;
    }
  }
}

function drawBlob(
  pen: Pen,
  player: Pick<Round.Player, "slot" | "x" | "y" | "facing">,
  cell: number,
  color: number,
  motion: Motion | undefined,
  now: number,
  jump: number,
): void {
  const radius = cell * BLOB_RADIUS;
  const cx = player.x * cell;
  const cy = player.y * cell;
  const phase = motion?.phase ?? 0;
  const squash =
    (motion?.squash ?? 0) +
    Math.sin(phase) * (motion?.moving === true ? BOB_LIFT : BOB_LIFT * HALF);
  const bob =
    motion?.moving === true ? Math.abs(Math.sin(phase)) * cell * BOB_LIFT : 0;
  pen.ellipse(
    cx,
    cy + radius * SHADOW_DROP,
    radius * BLOB_SHADOW_WIDTH * (1 - jump / cell),
    radius * SHADOW_HEIGHT,
    Palette.SHADOW,
  );
  pen.save();
  pen.translate(cx, cy + radius * BODY_HEIGHT - bob - jump);
  pen.scale(1 + squash, 1 - squash);
  pen.ellipse(
    0,
    -radius * BODY_HEIGHT,
    radius,
    radius * BODY_TALL,
    Palette.playerColor(color),
  );
  pen.shape(Palette.playerShade(color), (path) => {
    path.ellipse(
      0,
      -radius * BELLY_HEIGHT,
      radius * BELLY_WIDTH,
      radius * BELLY_TALL,
      0,
      0,
      Math.PI,
    );
  });
  pen.ellipse(
    -radius * SHINE_X,
    -radius * SHINE_Y,
    radius * SHINE_WIDTH,
    radius * SHINE_TALL,
    Palette.HIGHLIGHT,
    -SHINE_TILT,
  );
  const { dx, dy } = Arena.offsetOf(player.facing);
  const lookX = dx * radius * LOOK_X;
  const lookY = dy * radius * LOOK_Y;
  const blinking =
    (now / MS_PER_SECOND + player.slot) % BLINK_EVERY_S < BLINK_S;
  const open = blinking ? BLINK_TALL : 1;
  for (const side of [-1, 1]) {
    pen.ellipse(
      side * radius * EYE_SPACING + lookX,
      -radius * EYE_HEIGHT + lookY,
      radius * EYE_WIDTH,
      radius * EYE_TALL * open,
      Palette.PAPER,
    );
    pen.ellipse(
      side * radius * EYE_SPACING + lookX * PUPIL_REACH,
      -radius * EYE_HEIGHT + lookY * PUPIL_REACH,
      radius * PUPIL_WIDTH,
      radius * PUPIL_TALL * open,
      Palette.INK,
    );
    pen.ellipse(
      side * radius * CHEEK_SPACING + lookX,
      -radius * CHEEK_HEIGHT + lookY,
      radius * CHEEK_WIDTH,
      radius * CHEEK_TALL,
      Palette.BLUSH,
    );
  }
  pen.restore();
}
