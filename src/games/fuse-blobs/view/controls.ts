import * as Arena from "#/src/games/fuse-blobs/game/arena.ts";
import * as Dom from "#/src/kit/dom.ts";

export interface Controls {
  readonly element: HTMLElement;
  readonly direction: () => Arena.Direction | null;
  readonly onBomb: (handler: () => void) => void;
  readonly onEmote: (handler: (emote: number) => void) => void;
  readonly onTouchMode: (handler: (touch: boolean) => void) => void;
  readonly touchMode: () => boolean;
  readonly setActive: (active: boolean) => void;
}

const KEYS: Readonly<Record<string, Arena.Direction>> = {
  ArrowUp: Arena.Direction.Up,
  KeyW: Arena.Direction.Up,
  ArrowRight: Arena.Direction.Right,
  KeyD: Arena.Direction.Right,
  ArrowDown: Arena.Direction.Down,
  KeyS: Arena.Direction.Down,
  ArrowLeft: Arena.Direction.Left,
  KeyA: Arena.Direction.Left,
};

const BOMB_KEYS: ReadonlySet<string> = new Set(["Space", "Enter", "KeyE"]);

const EMOTE_KEY_PREFIX = "Digit";

const DEADZONE_PX = 8;

const STICK_RANGE_PX = 46;

const AXIS_HYSTERESIS = 1.15;

const HALF = 0.5;

const PRESS_MS = 220;

const PRESS_KEYFRAMES: Keyframe[] = [
  { transform: "scale(0.82)" },
  { transform: "scale(1.08)" },
  { transform: "scale(1)" },
];

export function create(emotes: number, signal: AbortSignal): Controls {
  return new Input(emotes, signal);
}

class Input implements Controls {
  public readonly element: HTMLElement;
  private readonly held: Arena.Direction[] = [];
  private tapped: Arena.Direction | null = null;
  private stickDirection: Arena.Direction | null = null;
  private stickPointer: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private active = false;
  private touch = false;
  private bombHandler: () => void = () => undefined;
  private emoteHandler: (emote: number) => void = () => undefined;
  private touchHandler: (touch: boolean) => void = () => undefined;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly bombButton: HTMLElement;

  public constructor(
    private readonly emotes: number,
    signal: AbortSignal,
  ) {
    this.knob = Dom.element("div", { className: "stick-knob" });
    this.base = Dom.element("div", { className: "stick" }, [this.knob]);
    this.bombButton = Dom.element("div", {
      className: "bomb-button",
      attributes: { "aria-hidden": "true" },
    });
    this.element = Dom.element("div", { className: "touch-layer" }, [
      this.base,
      this.bombButton,
    ]);
    this.element.addEventListener("pointerdown", (event) => {
      this.pointerDown(event);
    });
    this.element.addEventListener("pointermove", (event) => {
      this.pointerMove(event);
    });
    for (const name of ["pointerup", "pointercancel"]) {
      this.element.addEventListener(name, (event) => {
        if (event instanceof PointerEvent) {
          this.pointerUp(event);
        }
      });
    }
    window.addEventListener(
      "keydown",
      (event) => {
        this.keyDown(event);
      },
      { signal },
    );
    window.addEventListener(
      "keyup",
      (event) => {
        this.keyUp(event);
      },
      { signal },
    );
    window.addEventListener(
      "blur",
      () => {
        this.held.length = 0;
        this.tapped = null;
        this.releaseStick();
      },
      { signal },
    );
  }

  public direction(): Arena.Direction | null {
    if (!this.active) {
      return null;
    }
    const direction = this.stickDirection ?? this.held.at(-1) ?? this.tapped;
    this.tapped = null;
    return direction;
  }

  public onBomb(handler: () => void): void {
    this.bombHandler = handler;
  }

  public onEmote(handler: (emote: number) => void): void {
    this.emoteHandler = handler;
  }

  public onTouchMode(handler: (touch: boolean) => void): void {
    this.touchHandler = handler;
  }

  public touchMode(): boolean {
    return this.touch;
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.element.classList.toggle("active", active);
    if (!active) {
      this.held.length = 0;
      this.tapped = null;
      this.releaseStick();
    }
  }

  private setTouch(touch: boolean): void {
    if (this.touch !== touch) {
      this.touch = touch;
      this.touchHandler(touch);
    }
  }

  private keyDown(event: KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement) {
      return;
    }
    const direction = KEYS[event.code];
    if (direction !== undefined) {
      this.setTouch(false);
      event.preventDefault();
      if (!this.held.includes(direction)) {
        this.held.push(direction);
        this.tapped = direction;
      }
      return;
    }
    if (!this.active || event.repeat) {
      return;
    }
    if (BOMB_KEYS.has(event.code)) {
      event.preventDefault();
      this.setTouch(false);
      this.bombHandler();
      return;
    }
    if (event.code.startsWith(EMOTE_KEY_PREFIX)) {
      const emote = Number(event.code.slice(EMOTE_KEY_PREFIX.length)) - 1;
      if (Number.isInteger(emote) && emote >= 0 && emote < this.emotes) {
        this.emoteHandler(emote);
      }
    }
  }

  private keyUp(event: KeyboardEvent): void {
    const direction = KEYS[event.code];
    if (direction === undefined) {
      return;
    }
    const index = this.held.indexOf(direction);
    if (index !== -1) {
      this.held.splice(index, 1);
    }
  }

  private pointerDown(event: PointerEvent): void {
    if (!this.active) {
      return;
    }
    this.setTouch(event.pointerType !== "mouse");
    event.preventDefault();
    const leftSide = event.clientX < window.innerWidth * HALF;
    if (leftSide && this.stickPointer === null) {
      this.stickPointer = event.pointerId;
      this.stickOrigin = { x: event.clientX, y: event.clientY };
      this.element.setPointerCapture(event.pointerId);
      this.base.style.setProperty("left", `${String(event.clientX)}px`);
      this.base.style.setProperty("top", `${String(event.clientY)}px`);
      this.base.classList.add("held");
      this.moveKnob(0, 0);
      return;
    }
    if (!leftSide) {
      this.bombButton.animate(PRESS_KEYFRAMES, {
        duration: PRESS_MS,
        easing: "ease-out",
      });
      this.bombHandler();
    }
  }

  private pointerMove(event: PointerEvent): void {
    if (event.pointerId !== this.stickPointer) {
      return;
    }
    const dx = event.clientX - this.stickOrigin.x;
    const dy = event.clientY - this.stickOrigin.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > STICK_RANGE_PX ? STICK_RANGE_PX / distance : 1;
    this.moveKnob(dx * scale, dy * scale);
    if (distance < DEADZONE_PX) {
      this.stickDirection = null;
      return;
    }
    this.stickDirection = this.pickDirection(dx, dy);
    this.tapped = this.stickDirection;
  }

  private pickDirection(dx: number, dy: number): Arena.Direction {
    const horizontal = Math.abs(dx);
    const vertical = Math.abs(dy);
    const current = this.stickDirection;
    const keepHorizontal =
      current !== null &&
      Arena.isHorizontal(current) &&
      horizontal * AXIS_HYSTERESIS > vertical;
    const keepVertical =
      current !== null &&
      !Arena.isHorizontal(current) &&
      vertical * AXIS_HYSTERESIS > horizontal;
    const useHorizontal =
      keepHorizontal || (!keepVertical && horizontal > vertical);
    if (useHorizontal) {
      return dx > 0 ? Arena.Direction.Right : Arena.Direction.Left;
    }
    return dy > 0 ? Arena.Direction.Down : Arena.Direction.Up;
  }

  private pointerUp(event: PointerEvent): void {
    if (event.pointerId === this.stickPointer) {
      this.releaseStick();
    }
  }

  private releaseStick(): void {
    this.stickPointer = null;
    this.stickDirection = null;
    this.base.classList.remove("held");
    this.moveKnob(0, 0);
  }

  private moveKnob(x: number, y: number): void {
    this.knob.style.setProperty(
      "transform",
      `translate(${String(x)}px, ${String(y)}px)`,
    );
  }
}
