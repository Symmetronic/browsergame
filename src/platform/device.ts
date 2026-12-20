const DOUBLE_TAP_MS = 350;

const INTERACTIVE = "button, a, input, select, textarea, label, [role=button]";

export function preventZoom(): void {
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(
      name,
      (event) => {
        event.preventDefault();
      },
      { passive: false },
    );
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    },
    { passive: false },
  );
  let lastTap = -Infinity;
  document.addEventListener(
    "touchend",
    (event) => {
      const now = event.timeStamp;
      const target = event.target;
      const interactive =
        target instanceof Element && target.closest(INTERACTIVE) !== null;
      if (!interactive && now - lastTap < DOUBLE_TAP_MS) {
        event.preventDefault();
      }
      lastTap = now;
    },
    { passive: false },
  );
}

export class KeepAwake {
  private wanted = false;
  private sentinel: WakeLockSentinel | null = null;

  public constructor() {
    document.addEventListener("visibilitychange", () => {
      this.sync();
    });
  }

  public set(wanted: boolean): void {
    if (this.wanted !== wanted) {
      this.wanted = wanted;
      this.sync();
    }
  }

  private sync(): void {
    if (!this.wanted) {
      const sentinel = this.sentinel;
      this.sentinel = null;
      void sentinel?.release();
      return;
    }
    if (
      document.visibilityState !== "visible" ||
      (this.sentinel !== null && !this.sentinel.released) ||
      !("wakeLock" in navigator)
    ) {
      return;
    }
    navigator.wakeLock.request("screen").then(
      (sentinel) => {
        if (this.wanted) {
          this.sentinel = sentinel;
        } else {
          void sentinel.release();
        }
      },
      () => undefined,
    );
  }
}
