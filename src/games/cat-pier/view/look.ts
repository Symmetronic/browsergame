import { homeLook, type Look } from "#/src/games/cat-pier/game/lake.ts";
import type { Team } from "#/src/games/cat-pier/game/tuning.ts";
import * as THREE from "three";

const DRAG = {
  yaw: 0.005,
  pitch: 0.004,
  minPitch: -1.2,
  maxPitch: 0.5,
  keyPixels: 260,
} as const;
const SMOOTH = 18;
const HALF_SQRT = Math.SQRT1_2;
const DEGREES = THREE.MathUtils.DEG2RAD;

interface Orientation {
  readonly requestPermission?: () => Promise<string>;
}

function hasPermissionRequest(value: unknown): value is Orientation & {
  readonly requestPermission: () => Promise<string>;
} {
  return (
    typeof value === "function" &&
    "requestPermission" in value &&
    typeof value.requestPermission === "function"
  );
}

export class LookControl {
  private yaw = 0;
  private pitch = 0;
  private yawOffset = 0;
  private gyroOn = false;
  private hasGyro = false;
  private pendingCenter = true;
  private current: Look;
  private readonly device = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly screenTurn = new THREE.Quaternion();
  private readonly camTurn = new THREE.Quaternion(-HALF_SQRT, 0, 0, HALF_SQRT);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly forward = new THREE.Vector3();
  private readonly keys = new Set<string>();

  public constructor(private team: Team) {
    const home = homeLook(team);
    this.yaw = home.yaw;
    this.pitch = home.pitch;
    this.current = home;
  }

  public get usingGyro(): boolean {
    return this.hasGyro;
  }

  public async enableGyro(): Promise<void> {
    if (this.gyroOn || !("DeviceOrientationEvent" in window)) {
      return;
    }
    const ctor: unknown = window.DeviceOrientationEvent;
    try {
      if (
        hasPermissionRequest(ctor) &&
        (await ctor.requestPermission()) !== "granted"
      ) {
        return;
      }
      window.addEventListener("deviceorientation", this.onOrientation);
      this.gyroOn = true;
    } catch {
      return;
    }
  }

  public reset(team: Team): void {
    this.team = team;
    const home = homeLook(team);
    this.yaw = home.yaw;
    this.pitch = home.pitch;
    this.current = home;
    this.pendingCenter = true;
    this.recenter();
  }

  public recenter(): void {
    this.pendingCenter = false;
    if (this.hasGyro) {
      const { yaw } = this.deviceLook();
      this.yawOffset = homeLook(this.team).yaw - yaw;
      return;
    }
    const home = homeLook(this.team);
    this.yaw = home.yaw;
    this.pitch = home.pitch;
  }

  public drag(dx: number, dy: number): void {
    if (this.hasGyro) {
      this.yawOffset -= dx * DRAG.yaw;
      return;
    }
    this.yaw -= dx * DRAG.yaw;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * DRAG.pitch,
      DRAG.minPitch,
      DRAG.maxPitch,
    );
  }

  public key(code: string, down: boolean): boolean {
    if (!code.startsWith("Arrow")) {
      return false;
    }
    if (down) {
      this.keys.add(code);
    } else {
      this.keys.delete(code);
    }
    return true;
  }

  public update(dt: number): Look {
    const step = DRAG.keyPixels * dt;
    if (this.keys.has("ArrowLeft")) {
      this.drag(-step, 0);
    }
    if (this.keys.has("ArrowRight")) {
      this.drag(step, 0);
    }
    if (this.keys.has("ArrowUp")) {
      this.drag(0, -step);
    }
    if (this.keys.has("ArrowDown")) {
      this.drag(0, step);
    }
    const target = this.hasGyro
      ? this.gyroLook()
      : { yaw: this.yaw, pitch: this.pitch };
    const k = 1 - Math.exp(-dt * SMOOTH);
    const turn = Math.atan2(
      Math.sin(target.yaw - this.current.yaw),
      Math.cos(target.yaw - this.current.yaw),
    );
    this.current = {
      yaw: this.current.yaw + turn * k,
      pitch: this.current.pitch + (target.pitch - this.current.pitch) * k,
    };
    return this.current;
  }

  public dispose(): void {
    window.removeEventListener("deviceorientation", this.onOrientation);
  }

  private gyroLook(): Look {
    const look = this.deviceLook();
    return {
      yaw: look.yaw + this.yawOffset,
      pitch: THREE.MathUtils.clamp(look.pitch, DRAG.minPitch, DRAG.maxPitch),
    };
  }

  private deviceLook(): Look {
    this.forward.set(0, 0, -1).applyQuaternion(this.device);
    return {
      yaw: Math.atan2(-this.forward.x, -this.forward.z),
      pitch: Math.asin(THREE.MathUtils.clamp(this.forward.y, -1, 1)),
    };
  }

  private readonly onOrientation = (event: DeviceOrientationEvent): void => {
    if (event.alpha === null || event.beta === null || event.gamma === null) {
      return;
    }
    const angle = screen.orientation.angle;
    this.euler.set(
      event.beta * DEGREES,
      event.alpha * DEGREES,
      -event.gamma * DEGREES,
      "YXZ",
    );
    this.device
      .setFromEuler(this.euler)
      .multiply(this.camTurn)
      .multiply(this.screenTurn.setFromAxisAngle(this.zAxis, -angle * DEGREES));
    this.hasGyro = true;
    if (this.pendingCenter) {
      this.recenter();
    }
  };
}
