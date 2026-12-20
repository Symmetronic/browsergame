import { Step } from "#/src/games/cat-pier/game/events.ts";
import { Grade, type Rhythm } from "#/src/games/cat-pier/game/rhythm.ts";
import * as Dom from "#/src/kit/dom.ts";

export interface PawHandlers {
  readonly down: (lane: number) => void;
  readonly swipe: (lane: number, speed: number) => void;
}

export interface LaneState {
  readonly step: Step | null;
  readonly pending: number;
  readonly onFish: boolean;
}

const LANE_COLORS = { first: "#5b9cf0", second: "#f0975b" } as const;
const INK = {
  muted: "rgba(94, 68, 58, 0.55)",
  alert: "#d9534f",
  paper: "#fffaf2",
  grey: "#b9b0a8",
} as const;
const GRADE_COLORS: Readonly<Record<Grade, string>> = {
  [Grade.Perfect]: "#3fae6a",
  [Grade.Good]: "#d99a1e",
  [Grade.Miss]: "#d9534f",
  [Grade.Stray]: "#a89a90",
};
const GRADE_TEXT: Readonly<Record<Grade, string>> = {
  [Grade.Perfect]: "PURRFECT",
  [Grade.Good]: "GOOD",
  [Grade.Miss]: "MISS",
  [Grade.Stray]: "·",
};
const SWIPE = {
  minPixels: 24,
  maxMs: 700,
  minMs: 16,
  straightness: 0.8,
} as const;
const DRAW = {
  maxRatio: 2,
  hitInset: 16,
  laneInset: 6,
  laneTop: 4,
  laneRadius: 18,
  laneAlpha: 0.14,
  flashAlpha: 0.25,
  flashMs: 200,
  hitInsetX: 14,
  hitHalf: 4,
  hitRadius: 4,
  stroke: 2,
  travelMs: 1400,
  noteTop: 8,
  cull: 24,
  noteWidth: 0.5,
  noteMax: 150,
  noteHeight: 20,
  noteHit: 26,
  noteRadius: 10,
  noteStroke: 3,
  fadeMs: 250,
  missAlpha: 0.35,
  noteFont: 13,
  warnFont: 15,
  warnY: 22,
  promptMax: 22,
  promptDiv: 9,
  promptY: 0.45,
  promptFit: 0.88,
  blinkMs: 150,
  popMs: 700,
  popFont: 16,
  popLift: 34,
  popRise: 40,
} as const;
const MS = 1000;
const HALVES = 2;

function font(px: number): string {
  return `800 ${String(px)}px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif`;
}

function prompt(step: Step | null): string {
  switch (step) {
    case Step.Aim:
      return "SWIPE ↑ TOGETHER";
    case Step.Wait:
      return "wait…  (↑ recast)";
    case Step.Nibble:
      return "wait… not yet";
    case Step.Bite:
      return "TAP!";
    case Step.Flight:
    case Step.Fight:
    case Step.Back:
    case null:
      return "";
  }
}

interface Pop {
  readonly lane: number;
  readonly grade: Grade;
  readonly at: number;
}

export class Paws {
  public readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly pads: HTMLElement[];
  private lanes: number[] = [];
  private readonly pops: Pop[] = [];
  private readonly flashes = [0, 0];

  public constructor(
    private readonly handlers: PawHandlers,
    signal: AbortSignal,
  ) {
    this.canvas = Dom.element("canvas", { className: "lanes" });
    this.ctx = this.canvas.getContext("2d");
    this.pads = [0, 1].map((lane) =>
      Dom.element(
        "div",
        {
          className: `pad pad-${String(lane + 1)}`,
          attributes: {
            role: "button",
            "aria-label": `Paw ${String(lane + 1)}`,
          },
        },
        [
          Dom.element("b", { text: "🐾" }),
          Dom.element("span", { text: `PAW ${String(lane + 1)}` }),
          Dom.element("small", { text: "tap · swipe ↑" }),
        ],
      ),
    );
    this.pads.forEach((pad, lane) => {
      this.bindPad(pad, lane, signal);
    });
    this.element = Dom.element("div", { className: "paws" }, [
      this.canvas,
      Dom.element("div", { className: "pads" }, this.pads),
    ]);
  }

  public setLanes(lanes: readonly number[]): void {
    this.lanes = [...lanes];
    this.pads.forEach((pad, lane) => {
      pad.classList.toggle("hidden", !lanes.includes(lane));
    });
  }

  public pop(lane: number, grade: Grade): void {
    this.pops.push({ lane, grade, at: performance.now() });
  }

  public press(lane: number): void {
    const pad = this.pads[lane];
    pad?.classList.add("down");
    window.setTimeout(() => pad?.classList.remove("down"), DRAW.blinkMs);
  }

  public draw(rhythm: Rhythm, hostNow: number, state: LaneState): void {
    const context = this.ctx;
    if (context === null || this.lanes.length === 0) {
      return;
    }
    const ratio = Math.min(window.devicePixelRatio, DRAW.maxRatio);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (
      this.canvas.width !== Math.round(width * ratio) ||
      this.canvas.height !== Math.round(height * ratio)
    ) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.textAlign = "center";
    context.textBaseline = "middle";
    const laneWidth = width / this.lanes.length;
    const now = performance.now();
    this.lanes.forEach((lane, column) => {
      this.drawLane(
        { lane, x: column * laneWidth, width: laneWidth, height },
        rhythm,
        hostNow,
        now,
        state,
      );
    });
    this.drawPops(laneWidth, height, now);
  }

  private bindPad(pad: HTMLElement, lane: number, signal: AbortSignal): void {
    const active = new Map<number, { x: number; y: number; at: number }>();
    pad.addEventListener(
      "pointerdown",
      (event) => {
        event.preventDefault();
        if (pad.hasPointerCapture(event.pointerId)) {
          pad.releasePointerCapture(event.pointerId);
        }
        pad.setPointerCapture(event.pointerId);
        active.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
          at: performance.now(),
        });
        pad.classList.add("down");
        this.flashes[lane] = performance.now();
        this.handlers.down(lane);
      },
      { signal },
    );
    const end = (event: PointerEvent, cancel: boolean): void => {
      const start = active.get(event.pointerId);
      if (start === undefined) {
        return;
      }
      active.delete(event.pointerId);
      if (active.size === 0) {
        pad.classList.remove("down");
      }
      const dy = event.clientY - start.y;
      const dt = Math.max(SWIPE.minMs, performance.now() - start.at);
      const upward =
        dy < -SWIPE.minPixels &&
        Math.abs(dy) > Math.abs(event.clientX - start.x) * SWIPE.straightness;
      if (!cancel && upward && dt < SWIPE.maxMs) {
        this.handlers.swipe(
          lane,
          Math.abs(dy) / window.innerHeight / (dt / MS),
        );
      }
    };
    pad.addEventListener(
      "pointerup",
      (event) => {
        end(event, false);
      },
      { signal },
    );
    pad.addEventListener(
      "pointercancel",
      (event) => {
        end(event, true);
      },
      { signal },
    );
  }

  private drawLane(
    box: {
      readonly lane: number;
      readonly x: number;
      readonly width: number;
      readonly height: number;
    },
    rhythm: Rhythm,
    hostNow: number,
    now: number,
    state: LaneState,
  ): void {
    const context = this.ctx;
    if (context === null) {
      return;
    }
    const { lane, x, width, height } = box;
    const color = lane === 0 ? LANE_COLORS.first : LANE_COLORS.second;
    const hitY = height - DRAW.hitInset;
    const flash = Math.max(
      0,
      1 - (now - (this.flashes[lane] ?? 0)) / DRAW.flashMs,
    );
    context.fillStyle = color;
    context.globalAlpha = DRAW.laneAlpha + flash * DRAW.flashAlpha;
    context.beginPath();
    context.roundRect(
      x + DRAW.laneInset,
      DRAW.laneTop,
      width - DRAW.laneInset * HALVES,
      height - DRAW.laneTop * HALVES,
      DRAW.laneRadius,
    );
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = INK.paper;
    context.beginPath();
    context.roundRect(
      x + DRAW.hitInsetX,
      hitY - DRAW.hitHalf,
      width - DRAW.hitInsetX * HALVES,
      DRAW.hitHalf * HALVES,
      DRAW.hitRadius,
    );
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = DRAW.stroke;
    context.stroke();
    const notes = rhythm.visible().filter((n) => n.lane === lane);
    if (notes.length > 0) {
      for (const note of notes) {
        const y =
          hitY - ((note.at - hostNow) / DRAW.travelMs) * (hitY - DRAW.noteTop);
        if (y < -DRAW.cull || y > height + DRAW.cull) {
          continue;
        }
        const missed = note.grade === Grade.Miss;
        const judged = note.grade !== null && !missed;
        context.globalAlpha = missed ? DRAW.missAlpha : 1;
        if (judged) {
          context.globalAlpha = Math.max(
            0,
            1 - (hostNow - note.judgedAt) / DRAW.fadeMs,
          );
        }
        const noteWidth = Math.min(width * DRAW.noteWidth, DRAW.noteMax);
        const noteHeight = judged ? DRAW.noteHit : DRAW.noteHeight;
        context.fillStyle = !state.onFish || missed ? INK.grey : color;
        context.beginPath();
        context.roundRect(
          x + (width - noteWidth) / HALVES,
          y - noteHeight / HALVES,
          noteWidth,
          noteHeight,
          DRAW.noteRadius,
        );
        context.fill();
        context.strokeStyle = INK.paper;
        context.lineWidth = DRAW.noteStroke;
        context.stroke();
        context.fillStyle = INK.paper;
        context.font = font(DRAW.noteFont);
        context.fillText("🐾", x + width / HALVES, y + 1);
      }
      context.globalAlpha = 1;
      if (!state.onFish) {
        context.fillStyle = INK.alert;
        context.font = font(DRAW.warnFont);
        context.fillText("EYES LOST THE FISH", x + width / HALVES, DRAW.warnY);
      }
      return;
    }
    const blink = Math.floor(now / DRAW.blinkMs) % HALVES === 0;
    let text = prompt(state.step);
    let ink: string = state.step === Step.Bite && blink ? INK.alert : INK.muted;
    if (
      state.pending >= 0 &&
      (state.step === Step.Aim || state.step === Step.Wait)
    ) {
      text =
        state.pending === lane
          ? "✓ waiting for the other paw…"
          : "NOW! SWIPE ↑";
      ink = state.pending === lane || !blink ? color : INK.alert;
    }
    context.fillStyle = ink;
    context.font = font(Math.min(DRAW.promptMax, width / DRAW.promptDiv));
    context.fillText(
      text,
      x + width / HALVES,
      height * DRAW.promptY,
      width * DRAW.promptFit,
    );
  }

  private drawPops(laneWidth: number, height: number, now: number): void {
    const context = this.ctx;
    if (context === null) {
      return;
    }
    const hitY = height - DRAW.hitInset;
    for (const pop of [...this.pops]) {
      const age = (now - pop.at) / DRAW.popMs;
      const column = this.lanes.indexOf(pop.lane);
      if (age > 1 || column < 0) {
        this.pops.splice(this.pops.indexOf(pop), 1);
        continue;
      }
      context.globalAlpha = 1 - age;
      context.fillStyle = GRADE_COLORS[pop.grade];
      context.font = font(DRAW.popFont);
      context.fillText(
        GRADE_TEXT[pop.grade],
        column * laneWidth + laneWidth / HALVES,
        hitY - DRAW.popLift - age * DRAW.popRise,
      );
    }
    context.globalAlpha = 1;
  }
}
