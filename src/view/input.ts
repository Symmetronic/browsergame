type Direction = -1 | 0 | 1;

export interface Input {
  readonly pointerX: () => number | null;
  readonly direction: () => Direction;
}

const LEFT_KEYS = new Set(["ArrowLeft", "a", "A"]);

const RIGHT_KEYS = new Set(["ArrowRight", "d", "D"]);

function create(surface: HTMLElement): Input {
  let pointerX: number | null = null;
  let left = false;
  let right = false;

  function track(event: PointerEvent): void {
    pointerX = event.clientX;
  }

  function setKey(key: string, pressed: boolean): void {
    if (LEFT_KEYS.has(key)) {
      left = pressed;
      pointerX = null;
    }
    if (RIGHT_KEYS.has(key)) {
      right = pressed;
      pointerX = null;
    }
  }

  surface.addEventListener("pointerdown", track);
  surface.addEventListener("pointermove", track);
  window.addEventListener("keydown", (event) => {
    setKey(event.key, true);
  });
  window.addEventListener("keyup", (event) => {
    setKey(event.key, false);
  });
  window.addEventListener("blur", () => {
    left = false;
    right = false;
  });

  return {
    pointerX: () => pointerX,
    direction() {
      if (left === right) {
        return 0;
      }
      return left ? -1 : 1;
    },
  };
}

export const Input = { create } as const;
