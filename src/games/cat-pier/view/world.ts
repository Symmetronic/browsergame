import type { Outfit } from "#/src/games/cat-pier/game/cosmetics.ts";
import type { FishView } from "#/src/games/cat-pier/game/events.ts";
import {
  cameraPosition,
  catPosition,
  inLake,
  type Look,
  type Point,
} from "#/src/games/cat-pier/game/lake.ts";
import {
  HEIGHTS,
  LAKE,
  PIERS,
  Team,
  TEAMS,
} from "#/src/games/cat-pier/game/tuning.ts";
import {
  blob,
  Cat,
  disposeModels,
  felt,
  FishModel,
  Gull,
  soft,
  TEAM_COLORS,
} from "#/src/games/cat-pier/view/models.ts";
import * as THREE from "three";

const HALVES = 2;
const TAU = Math.PI * HALVES;
const QUARTER_TURN = Math.PI / HALVES;

const VIEW = {
  fov: 60,
  near: 0.05,
  far: 500,
  pixelRatio: 2,
  exposure: 1.05,
  fogNear: 45,
  fogFar: 150,
  minFov: 50,
  maxFov: 80,
  baseFov: 33,
} as const;
const PALETTE = {
  fog: 0xf6d2b8,
  skyTop: 0x8fb8e8,
  skyMid: 0xf7c6b0,
  skyLow: 0xffe1b8,
  sunDisc: 0xfff0c8,
  hemiSky: 0xffe8d6,
  hemiGround: 0x6d8f6a,
  sun: 0xffd2a1,
  rim: 0xbcd7ff,
  grass: 0x9ccc7a,
  sand: 0xf0d9a8,
  bottom: 0x4f8a7a,
  hills: { meadow: 0x8fbf78, moss: 0x7fb27a, fern: 0xa3c98a },
  crowns: { leaf: 0x6fb27a, lime: 0x86c07f, pine: 0x5fa58a },
  blossom: 0xe9a5b5,
  trunk: 0x9b6b46,
  pebble: 0xc9c2b8,
  reed: 0x7fa65a,
  reedHead: 0x8a5a3a,
  pad: 0x6fae6a,
  lily: 0xffc2d4,
  wood: 0xc08a5c,
  woodDark: 0x9b6b46,
  lantern: 0xffe2a0,
  lanternGlow: 0xffc870,
  lanternLight: 0xffc27a,
  cloud: 0xfff3ea,
  cloudGlow: 0xffd9c2,
  water: 0x5fb3c2,
  waterSheen: 0xffd6b0,
  ripple: 0xffffff,
  mote: 0xfff1b0,
  ringOk: 0x7dffa8,
  ringBad: 0xff7a7a,
  reticle: 0xffffff,
  bobberTop: 0xe5484d,
  bobberBottom: 0xffffff,
  line: 0x3a2f2a,
  bulbs: { gold: 0xffd36b, rose: 0xff7b7b, ice: 0x8fe3ff, mint: 0x9cff9c },
} as const;

const SKY = {
  radius: 300,
  wide: 24,
  tall: 16,
  midFrom: 0.25,
  midSpan: 0.6,
  lowLift: 0.1,
  lowSpan: 0.35,
  sunRadius: 9,
  sunX: -90,
  sunY: 32,
  sunZ: -250,
} as const;
const LIGHT = {
  hemi: 1.6,
  sun: 2.6,
  sunX: -14,
  sunY: 16,
  sunZ: -18,
  targetZ: -6,
  shadowMap: 1024,
  shadowSize: 12,
  shadowNear: 1,
  shadowFar: 60,
  shadowRadius: 6,
  shadowBias: -0.0015,
  rim: 0.7,
  rimX: 8,
  rimY: 6,
  rimZ: 10,
} as const;
const LAND = {
  ground: 280,
  shore: 2.5,
  sandInner: 0.5,
  curve: 72,
  groundY: 0.05,
  bottomY: -1.6,
  circle: 48,
  hills: 16,
  hillMin: 1.7,
  hillMax: 2.6,
  hillY: -2,
  hillClear: 45,
  hillW: { min: 16, max: 30 },
  hillH: { min: 6, max: 14 },
  hillD: { min: 14, max: 26 },
  trees: 70,
  treeMin: 1.12,
  treeMax: 1.7,
  treeClear: 14,
  blossomChance: 0.12,
  trunk: { radius: 0.22, length: 1.4, caps: 4, sides: 8, y: 0.8 },
  crownA: { sx: 1.4, sy: 1.3, sz: 1.4, y: 2.4 },
  crownB: { sx: 1.0, sy: 0.95, sz: 1.0, y: 3.3 },
  crownJitter: 0.6,
  treeScale: { min: 0.9, max: 1.8 },
  pebbles: 30,
  pebbleMin: 0.99,
  pebbleMax: 1.08,
  pebbleClear: 4,
  pebbleW: { min: 0.3, max: 0.9 },
  pebbleH: { min: 0.2, max: 0.4 },
  reedSpots: 36,
  reedEdge: 0.985,
  reedsPerSpot: 5,
  reedSpread: 1,
  reedY: -0.25,
  reedClear: 9,
  reedStem: { radius: 0.03, length: 1.3, caps: 2, sides: 6, y: 0.65 },
  reedHead: { radius: 0.07, length: 0.22, caps: 4, sides: 8, y: 1.35 },
  reedScale: { min: 0.8, max: 1.3 },
  pads: 26,
  padMargin: 3,
  padClear: 3.5,
  padRadius: 0.5,
  padHeight: 0.04,
  padSides: 20,
  padNotch: 0.3,
  padLift: 0.03,
  padScale: { min: 0.6, max: 1.3 },
  lilyChance: 0.35,
  lily: { sx: 0.12, sy: 0.09, sz: 0.12, y: 0.1 },
  clouds: 9,
  cloudPuffs: 5,
  cloudGap: 6,
  cloudShift: 12,
  cloudW: { min: 5, max: 9 },
  cloudH: { min: 3, max: 5 },
  cloudD: { min: 4, max: 7 },
  cloudX: 160,
  cloudY: { min: 45, max: 75 },
  cloudZ: { min: -220, max: -80 },
  cloudSpeed: { min: 0.5, max: 1.4 },
  cloudWrap: 180,
  cloudGlow: 0.25,
} as const;
const DOCK = {
  planks: 34,
  plankRadius: 0.11,
  plankLength: 1.75,
  plankStep: 0.25,
  plankStart: 7.4,
  plankFlat: 0.6,
  plankDrop: 0.1,
  jitter: 0.02,
  posts: { shore: 6.2, middle: 3.6, inner: 1.0, end: -0.6 },
  postX: 0.95,
  postY: -0.6,
  postRadius: 0.11,
  postLength: 1.6,
  lanternX: -0.85,
  lanternZ: 0.4,
  poleRadius: 0.04,
  poleLength: 1.2,
  poleY: 0.6,
  glass: { sx: 0.12, sy: 0.15, sz: 0.12, y: 1.3 },
  glow: 2.2,
  glowRange: 6,
  glowDecay: 1.6,
  gull: { x: 1.2, y: -0.1, z: 1.6 },
  bulbs: 26,
  bulbRadius: 0.05,
  bulbY: 0.85,
  bulbSag: 0.12,
  bulbSpan: 6.8,
  lightsGlow: 1.4,
  lightsRange: 9,
} as const;
const WATER = {
  pad: 6,
  segW: 56,
  segD: 48,
  roughness: 0.18,
  opacity: 0.72,
  clearcoat: 0.6,
  sheen: 0.4,
  waveX: 0.22,
  waveXRate: 0.9,
  waveXSize: 0.04,
  waveZ: 0.27,
  waveZRate: 0.7,
  waveZSize: 0.035,
  normalsEvery: 3,
  normalsRate: 10,
} as const;
const RIPPLE = {
  inner: 0.88,
  outer: 1,
  segments: 40,
  opacity: 0.55,
  lift: 0.05,
  life: 1.4,
  grow: 1.6,
  start: 0.2,
} as const;
const MOTES = {
  count: 40,
  x: 14,
  yMin: 0.3,
  yMax: 3,
  zMin: -14,
  zMax: 2,
  size: 0.06,
  opacity: 0.8,
  driftRate: 0.3,
  drift: 0.6,
  bobRate: 0.5,
  bobPhase: 0.7,
  bob: 0.3,
} as const;
const MARKS = {
  inner: 0.8,
  innerReticle: 0.85,
  outer: 1,
  segments: 40,
  opacity: 0.8,
  reticleOpacity: 0.85,
  lift: 0.08,
  ringOrder: 6,
  reticleOrder: 5,
  pulse: 150,
  pulseSize: 0.05,
  ringBase: 0.85,
  reticleBase: 0.6,
  reticleRate: 3,
  reticleSize: 0.04,
} as const;
const BOBBER = {
  top: { sx: 0.09, sy: 0.08, sz: 0.09, y: 0.02 },
  bottom: { sx: 0.085, sy: 0.05, sz: 0.085, y: -0.04 },
  points: 16,
  opacity: 0.8,
  lineLift: 0.06,
  fightSag: 0.05,
  sag: 0.35,
} as const;
const MENU = {
  orbitRate: 0.06,
  orbitX: 4.5,
  orbitY: 2.6,
  orbitZ: 2.5,
  back: 3,
  lookUp: 0.6,
  lookAhead: 3,
} as const;
const FISH_MOTION = {
  smooth: 14,
  swim: 8,
  fight: 22,
  tail: 0.45,
  tailFight: 0.7,
  rollRate: 0.5,
  roll: 0.5,
} as const;
const CAT_TURN = 8;
const REED = { rate: 0.8, sway: 0.06 } as const;

function between(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(list: readonly T[], index: number): T | undefined {
  return list[index % list.length];
}

interface Ripple {
  readonly mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  readonly size: number;
  age: number;
}

interface Reed {
  readonly group: THREE.Group;
  readonly phase: number;
}

interface Cloud {
  readonly group: THREE.Group;
  readonly speed: number;
}

interface SwimmingFish {
  readonly model: FishModel;
  phase: number;
}

class PierScene {
  public readonly group = new THREE.Group();
  public readonly gull = new Gull();
  public readonly bobber = new THREE.Group();
  public readonly line: THREE.Line<
    THREE.BufferGeometry,
    THREE.LineBasicMaterial
  >;
  public cat: Cat;
  public talkUntil = 0;
  public flapUntil = 0;
  private outfitKey = "";
  private readonly lights = new THREE.Group();
  private readonly lightsGlow: THREE.PointLight;
  private readonly linePoints: Float32Array;

  public constructor(
    private readonly scene: THREE.Scene,
    public readonly team: Team,
  ) {
    const pier = PIERS[team];
    const at = catPosition(team);
    this.group.position.set(at.x, 0, at.z);
    this.group.rotation.y = pier.yaw;
    const wood = soft(PALETTE.wood);
    const woodDark = soft(PALETTE.woodDark);
    const plank = new THREE.CapsuleGeometry(
      DOCK.plankRadius,
      DOCK.plankLength,
      LAND.trunk.caps,
      LAND.trunk.sides,
    ).rotateZ(QUARTER_TURN);
    for (let i = 0; i < DOCK.planks; i++) {
      const mesh = new THREE.Mesh(
        plank,
        i % LAND.trunk.caps === 0 ? woodDark : wood,
      );
      mesh.position.set(
        between(-DOCK.jitter, DOCK.jitter),
        HEIGHTS.dock - DOCK.plankDrop,
        DOCK.plankStart - i * DOCK.plankStep,
      );
      mesh.scale.set(1, DOCK.plankFlat, 1);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    const post = new THREE.CapsuleGeometry(
      DOCK.postRadius,
      DOCK.postLength,
      LAND.trunk.caps,
      LAND.trunk.sides,
    );
    for (const z of Object.values(DOCK.posts)) {
      for (const side of [-1, 1]) {
        const mesh = new THREE.Mesh(post, woodDark);
        mesh.position.set(side * DOCK.postX, DOCK.postY, z);
        this.group.add(mesh);
      }
    }
    const lantern = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CapsuleGeometry(
        DOCK.poleRadius,
        DOCK.poleLength,
        LAND.trunk.caps,
        LAND.trunk.sides,
      ),
      woodDark,
    );
    pole.position.y = DOCK.poleY;
    const glass = blob(
      new THREE.MeshStandardMaterial({
        color: PALETTE.lantern,
        emissive: PALETTE.lanternGlow,
        emissiveIntensity: DOCK.lightsGlow,
      }),
      DOCK.glass,
      true,
    );
    glass.castShadow = false;
    const glow = new THREE.PointLight(
      PALETTE.lanternLight,
      DOCK.glow,
      DOCK.glowRange,
      DOCK.glowDecay,
    );
    glow.position.y = DOCK.glass.y;
    lantern.add(pole, glass, glow);
    lantern.position.set(
      team === Team.Red ? DOCK.lanternX : -DOCK.lanternX,
      HEIGHTS.dock,
      DOCK.lanternZ,
    );
    this.group.add(lantern);
    const flag = blob(
      felt(TEAM_COLORS[team]),
      {
        sx: DOCK.glass.sx,
        sy: DOCK.glass.sy,
        sz: DOCK.glass.sz,
        y: DOCK.glass.y + DOCK.glass.sy,
      },
      true,
    );
    lantern.add(flag);
    for (let i = 0; i < DOCK.bulbs; i++) {
      const side = i % HALVES === 0 ? -1 : 1;
      const k = Math.floor(i / HALVES) / (DOCK.bulbs / HALVES);
      const bulb = blob(
        new THREE.MeshStandardMaterial({
          color: pick(Object.values(PALETTE.bulbs), i) ?? PALETTE.lantern,
          emissive: pick(Object.values(PALETTE.bulbs), i) ?? PALETTE.lantern,
          emissiveIntensity: DOCK.lightsGlow,
        }),
        {
          sx: DOCK.bulbRadius,
          sy: DOCK.bulbRadius,
          sz: DOCK.bulbRadius,
          x: side * DOCK.postX,
          y: DOCK.bulbY - Math.sin(k * TAU * HALVES) * DOCK.bulbSag,
          z: DOCK.plankStart - DOCK.plankStep - k * DOCK.bulbSpan,
        },
        true,
      );
      bulb.castShadow = false;
      this.lights.add(bulb);
    }
    this.lightsGlow = new THREE.PointLight(
      pick(Object.values(PALETTE.bulbs), 0) ?? PALETTE.lantern,
      DOCK.glow,
      DOCK.lightsRange,
      DOCK.glowDecay,
    );
    this.lightsGlow.position.set(0, DOCK.bulbY, DOCK.plankStart / HALVES);
    this.lights.add(this.lightsGlow);
    this.lights.visible = false;
    this.group.add(this.lights);
    this.gull.group.position.set(
      team === Team.Red ? DOCK.gull.x : -DOCK.gull.x,
      HEIGHTS.dock + DOCK.gull.y,
      DOCK.gull.z,
    );
    this.group.add(this.gull.group);
    this.cat = new Cat(team, { hat: null, neck: null, fur: null }, false);
    this.cat.group.position.set(0, HEIGHTS.dock, 0);
    this.cat.group.rotation.y = pier.yaw;
    scene.add(this.group);
    this.scene.add(this.cat.group);
    this.bobber.add(
      blob(felt(PALETTE.bobberTop), BOBBER.top, true),
      blob(felt(PALETTE.bobberBottom), BOBBER.bottom, true),
    );
    this.bobber.visible = false;
    scene.add(this.bobber);
    this.linePoints = new Float32Array(BOBBER.points * HALVES + BOBBER.points);
    const geometry = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.BufferAttribute(this.linePoints, HALVES + 1),
    );
    this.line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({
        color: PALETTE.line,
        transparent: true,
        opacity: BOBBER.opacity,
      }),
    );
    this.line.frustumCulled = false;
    this.line.visible = false;
    scene.add(this.line);
  }

  public dress(outfit: Outfit, santa: boolean, lights: boolean): void {
    this.lights.visible = lights;
    const key = `${JSON.stringify(outfit)}-${String(santa)}`;
    if (key === this.outfitKey) {
      return;
    }
    this.outfitKey = key;
    const old = this.cat;
    this.cat = new Cat(this.team, outfit, santa);
    this.cat.group.position.copy(old.group.position);
    this.cat.group.rotation.y = old.group.rotation.y;
    this.scene.remove(old.group);
    this.scene.add(this.cat.group);
  }

  public turn(yaw: number, dt: number): void {
    const at = catPosition(this.team);
    this.cat.group.position.set(at.x, at.y, at.z);
    const d = Math.atan2(
      Math.sin(yaw - this.cat.group.rotation.y),
      Math.cos(yaw - this.cat.group.rotation.y),
    );
    this.cat.group.rotation.y += d * Math.min(1, dt * CAT_TURN);
  }

  public tipWorld(): THREE.Vector3 {
    this.cat.group.updateMatrixWorld(true);
    return this.tip(new THREE.Vector3());
  }

  public showLine(bob: Point | null, fighting: boolean, k: number): void {
    if (bob === null) {
      this.bobber.visible = false;
      this.line.visible = false;
      return;
    }
    if (!this.bobber.visible) {
      this.bobber.position.set(bob.x, bob.y, bob.z);
    }
    this.bobber.position.lerp(new THREE.Vector3(bob.x, bob.y, bob.z), k);
    this.bobber.visible = true;
    this.line.visible = true;
    const a = this.tipWorld();
    const b = this.bobber.position;
    const sag = fighting ? BOBBER.fightSag : BOBBER.sag;
    const last = BOBBER.points - 1;
    for (let i = 0; i < BOBBER.points; i++) {
      const t = i / last;
      this.linePoints.set(
        [
          a.x + (b.x - a.x) * t,
          a.y + (b.y + BOBBER.lineLift - a.y) * t - Math.sin(Math.PI * t) * sag,
          a.z + (b.z - a.z) * t,
        ],
        i * (HALVES + 1),
      );
    }
    const attribute = this.line.geometry.getAttribute("position");
    attribute.needsUpdate = true;
  }

  public animate(
    t: number,
    now: number,
    excite: number,
    camera: THREE.Vector3,
  ): void {
    this.cat.animate(t, excite);
    const g = this.gull.group;
    const local = this.group.worldToLocal(camera.clone());
    g.rotation.y = Math.atan2(local.x - g.position.x, local.z - g.position.z);
    this.gull.animate(t, now < this.talkUntil, now < this.flapUntil);
  }

  private tip(target: THREE.Vector3): THREE.Vector3 {
    return this.cat.tip.getWorldPosition(target);
  }
}

export class World {
  public readonly camera = new THREE.PerspectiveCamera(
    VIEW.fov,
    1,
    VIEW.near,
    VIEW.far,
  );
  public readonly piers: Readonly<Record<Team, PierScene>>;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly ripples: Ripple[] = [];
  private readonly rippleGeometry = new THREE.RingGeometry(
    RIPPLE.inner,
    RIPPLE.outer,
    RIPPLE.segments,
  ).rotateX(-QUARTER_TURN);
  private readonly reeds: Reed[] = [];
  private readonly clouds: Cloud[] = [];
  private readonly fish = new Map<number, SwimmingFish>();
  private readonly water: THREE.Mesh<
    THREE.PlaneGeometry,
    THREE.MeshPhysicalMaterial
  >;
  private readonly waterBase: Float32Array;
  private readonly motes: THREE.Points<
    THREE.BufferGeometry,
    THREE.PointsMaterial
  >;
  private readonly moteBase: Float32Array;
  private readonly ring: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly reticle: THREE.Mesh<
    THREE.RingGeometry,
    THREE.MeshBasicMaterial
  >;

  public constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, VIEW.pixelRatio),
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = VIEW.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(PALETTE.fog, VIEW.fogNear, VIEW.fogFar);
    this.scene.add(this.camera);
    this.buildSky();
    this.buildLights();
    this.buildLand();
    this.buildPlants();
    this.buildClouds();
    const geometry = new THREE.PlaneGeometry(
      LAKE.rx * HALVES + WATER.pad,
      LAKE.rz * HALVES + WATER.pad,
      WATER.segW,
      WATER.segD,
    );
    geometry.rotateX(-QUARTER_TURN);
    this.waterBase = Float32Array.from(geometry.getAttribute("position").array);
    this.water = new THREE.Mesh(
      geometry,
      new THREE.MeshPhysicalMaterial({
        color: PALETTE.water,
        roughness: WATER.roughness,
        transparent: true,
        opacity: WATER.opacity,
        clearcoat: WATER.clearcoat,
        sheen: WATER.sheen,
        sheenColor: new THREE.Color(PALETTE.waterSheen),
      }),
    );
    this.water.position.set(LAKE.cx, HEIGHTS.water, LAKE.cz);
    this.water.receiveShadow = true;
    this.scene.add(this.water);
    const motes = new Float32Array(MOTES.count * (HALVES + 1));
    for (let i = 0; i < MOTES.count; i++) {
      motes.set(
        [
          between(-MOTES.x, MOTES.x),
          between(MOTES.yMin, MOTES.yMax),
          between(MOTES.zMin, MOTES.zMax),
        ],
        i * (HALVES + 1),
      );
    }
    this.moteBase = motes.slice();
    this.motes = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.BufferAttribute(motes, HALVES + 1),
      ),
      new THREE.PointsMaterial({
        color: PALETTE.mote,
        size: MOTES.size,
        transparent: true,
        opacity: MOTES.opacity,
        depthWrite: false,
      }),
    );
    this.scene.add(this.motes);
    this.ring = this.marker(
      MARKS.inner,
      PALETTE.ringOk,
      MARKS.opacity,
      MARKS.ringOrder,
    );
    this.reticle = this.marker(
      MARKS.innerReticle,
      PALETTE.reticle,
      MARKS.reticleOpacity,
      MARKS.reticleOrder,
    );
    this.piers = {
      [Team.Red]: new PierScene(this.scene, Team.Red),
      [Team.Blue]: new PierScene(this.scene, Team.Blue),
    };
  }

  public resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    const fov = THREE.MathUtils.radToDeg(
      HALVES *
        Math.atan(Math.tan(THREE.MathUtils.degToRad(VIEW.baseFov)) / aspect),
    );
    this.camera.fov = THREE.MathUtils.clamp(fov, VIEW.minFov, VIEW.maxFov);
    this.camera.updateProjectionMatrix();
  }

  public view(team: Team, look: Look): void {
    const p = cameraPosition(team, look);
    this.camera.position.set(p.x, p.y, p.z);
    this.camera.rotation.set(look.pitch, look.yaw, 0, "YXZ");
    this.camera.updateMatrixWorld();
  }

  public orbit(t: number, team: Team): void {
    const at = catPosition(team);
    const a = t * MENU.orbitRate;
    this.camera.position.set(
      at.x + Math.sin(a) * MENU.orbitX,
      MENU.orbitY,
      at.z + MENU.back + Math.cos(a) * MENU.orbitZ,
    );
    this.camera.lookAt(at.x, at.y + MENU.lookUp, at.z - MENU.lookAhead);
    this.camera.updateMatrixWorld();
  }

  public ripple(x: number, z: number, size: number): void {
    const mesh = new THREE.Mesh(
      this.rippleGeometry,
      new THREE.MeshBasicMaterial({
        color: PALETTE.ripple,
        transparent: true,
        opacity: RIPPLE.opacity,
        depthWrite: false,
      }),
    );
    mesh.position.set(x, HEIGHTS.water + RIPPLE.lift, z);
    this.scene.add(mesh);
    this.ripples.push({ mesh, size, age: 0 });
  }

  public syncFish(list: readonly FishView[], dt: number, exact: boolean): void {
    const seen = new Set<number>();
    const k = exact ? 1 : 1 - Math.exp(-dt * FISH_MOTION.smooth);
    for (const view of list) {
      seen.add(view.id);
      let fish = this.fish.get(view.id);
      if (fish === undefined) {
        fish = {
          model: new FishModel(view.species),
          phase: Math.random() * TAU,
        };
        fish.model.group.position.set(view.x, view.y, view.z);
        this.fish.set(view.id, fish);
        this.scene.add(fish.model.group);
      }
      const group = fish.model.group;
      group.position.lerp(new THREE.Vector3(view.x, view.y, view.z), k);
      const turn = Math.atan2(
        Math.sin(view.yaw - group.rotation.y),
        Math.cos(view.yaw - group.rotation.y),
      );
      fish.phase += dt * (view.hooked ? FISH_MOTION.fight : FISH_MOTION.swim);
      group.rotation.set(
        -view.pitch,
        group.rotation.y + turn * k,
        view.hooked
          ? Math.sin(fish.phase * FISH_MOTION.rollRate) * FISH_MOTION.roll
          : 0,
      );
      fish.model.tail.rotation.y =
        Math.sin(fish.phase) *
        (view.hooked ? FISH_MOTION.tailFight : FISH_MOTION.tail);
    }
    for (const [id, fish] of this.fish) {
      if (!seen.has(id)) {
        this.scene.remove(fish.model.group);
        this.fish.delete(id);
      }
    }
  }

  public fishPosition(id: number): THREE.Vector3 | null {
    return this.fish.get(id)?.model.group.position ?? null;
  }

  public clearFish(): void {
    this.syncFish([], 0, true);
  }

  public showRing(at: THREE.Vector3 | null, ok: boolean, now: number): void {
    this.ring.visible = at !== null;
    if (at !== null) {
      this.ring.position.set(at.x, HEIGHTS.water + MARKS.lift, at.z);
      this.ring.scale.setScalar(
        MARKS.ringBase + Math.sin(now / MARKS.pulse) * MARKS.pulseSize,
      );
      this.ring.material.color.set(ok ? PALETTE.ringOk : PALETTE.ringBad);
    }
  }

  public showReticle(at: Point | null, t: number): void {
    this.reticle.visible = at !== null && inLake(at);
    if (at !== null) {
      this.reticle.position.set(at.x, HEIGHTS.water + MARKS.lift, at.z);
      this.reticle.scale.setScalar(
        MARKS.reticleBase + Math.sin(t * MARKS.reticleRate) * MARKS.reticleSize,
      );
    }
  }

  public update(dt: number, t: number): void {
    const positions = this.water.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const x = this.waterBase[i * (HALVES + 1)] ?? 0;
      const z = this.waterBase[i * (HALVES + 1) + HALVES] ?? 0;
      positions.setY(
        i,
        Math.sin(x * WATER.waveX + t * WATER.waveXRate) * WATER.waveXSize +
          Math.cos(z * WATER.waveZ + t * WATER.waveZRate) * WATER.waveZSize,
      );
    }
    positions.needsUpdate = true;
    if (Math.floor(t * WATER.normalsRate) % WATER.normalsEvery === 0) {
      this.water.geometry.computeVertexNormals();
    }
    for (const ripple of [...this.ripples]) {
      ripple.age += dt / RIPPLE.life;
      ripple.mesh.scale.setScalar(
        ripple.size * (RIPPLE.start + ripple.age * RIPPLE.grow),
      );
      ripple.mesh.material.opacity = RIPPLE.opacity * (1 - ripple.age);
      if (ripple.age >= 1) {
        this.scene.remove(ripple.mesh);
        ripple.mesh.material.dispose();
        this.ripples.splice(this.ripples.indexOf(ripple), 1);
      }
    }
    for (const reed of this.reeds) {
      reed.group.rotation.z = Math.sin(t * REED.rate + reed.phase) * REED.sway;
    }
    for (const cloud of this.clouds) {
      cloud.group.position.x += cloud.speed * dt;
      if (cloud.group.position.x > LAND.cloudWrap) {
        cloud.group.position.x = -LAND.cloudWrap;
      }
    }
    const motes = this.motes.geometry.getAttribute("position");
    for (let i = 0; i < motes.count; i++) {
      const base = i * (HALVES + 1);
      motes.setXY(
        i,
        (this.moteBase[base] ?? 0) +
          Math.sin(t * MOTES.driftRate + i) * MOTES.drift,
        (this.moteBase[base + 1] ?? 0) +
          Math.sin(t * MOTES.bobRate + i * MOTES.bobPhase) * MOTES.bob,
      );
    }
    motes.needsUpdate = true;
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.clearFish();
    this.scene.traverse((node) => {
      if (
        node instanceof THREE.Mesh ||
        node instanceof THREE.Line ||
        node instanceof THREE.Points
      ) {
        const mesh: THREE.Mesh | THREE.Line | THREE.Points = node;
        const material: THREE.Material | THREE.Material[] = mesh.material;
        for (const m of Array.isArray(material) ? material : [material]) {
          m.dispose();
        }
      }
    });
    this.rippleGeometry.dispose();
    this.water.geometry.dispose();
    this.motes.geometry.dispose();
    disposeModels();
    this.renderer.dispose();
  }

  private marker(
    inner: number,
    color: number,
    opacity: number,
    order: number,
  ): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, MARKS.outer, MARKS.segments).rotateX(
        -QUARTER_TURN,
      ),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: false,
      }),
    );
    mesh.renderOrder = order;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  private buildSky(): void {
    const geometry = new THREE.SphereGeometry(SKY.radius, SKY.wide, SKY.tall);
    const top = new THREE.Color(PALETTE.skyTop);
    const mid = new THREE.Color(PALETTE.skyMid);
    const low = new THREE.Color(PALETTE.skyLow);
    const position = geometry.getAttribute("position");
    const colors = new Float32Array(position.count * (HALVES + 1));
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / SKY.radius;
      const color =
        y > SKY.midFrom
          ? mid.clone().lerp(top, Math.min(1, (y - SKY.midFrom) / SKY.midSpan))
          : low.clone().lerp(mid, Math.max(0, (y + SKY.lowLift) / SKY.lowSpan));
      colors.set([color.r, color.g, color.b], i * (HALVES + 1));
    }
    geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(colors, HALVES + 1),
    );
    this.scene.add(
      new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.BackSide,
          fog: false,
        }),
      ),
    );
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(SKY.sunRadius, SKY.wide),
      new THREE.MeshBasicMaterial({ color: PALETTE.sunDisc, fog: false }),
    );
    sun.position.set(SKY.sunX, SKY.sunY, SKY.sunZ);
    sun.lookAt(0, 0, 0);
    this.scene.add(sun);
  }

  private buildLights(): void {
    this.scene.add(
      new THREE.HemisphereLight(
        PALETTE.hemiSky,
        PALETTE.hemiGround,
        LIGHT.hemi,
      ),
    );
    const sun = new THREE.DirectionalLight(PALETTE.sun, LIGHT.sun);
    sun.position.set(LIGHT.sunX, LIGHT.sunY, LIGHT.sunZ);
    sun.target.position.set(0, 0, LIGHT.targetZ);
    sun.castShadow = true;
    sun.shadow.mapSize.set(LIGHT.shadowMap, LIGHT.shadowMap);
    const camera = sun.shadow.camera;
    camera.left = -LIGHT.shadowSize;
    camera.right = LIGHT.shadowSize;
    camera.top = LIGHT.shadowSize;
    camera.bottom = -LIGHT.shadowSize;
    camera.near = LIGHT.shadowNear;
    camera.far = LIGHT.shadowFar;
    sun.shadow.radius = LIGHT.shadowRadius;
    sun.shadow.bias = LIGHT.shadowBias;
    const rim = new THREE.DirectionalLight(PALETTE.rim, LIGHT.rim);
    rim.position.set(LIGHT.rimX, LIGHT.rimY, LIGHT.rimZ);
    this.scene.add(sun, sun.target, rim);
  }

  private ellipse<T extends THREE.Path>(path: T, grow: number): T {
    path.absellipse(
      LAKE.cx,
      -LAKE.cz,
      LAKE.rx + grow,
      LAKE.rz + grow,
      0,
      TAU,
      false,
    );
    return path;
  }

  private ringPoint(spread: number): { x: number; z: number } {
    const a = between(0, TAU);
    return {
      x: LAKE.cx + Math.cos(a) * LAKE.rx * spread,
      z: LAKE.cz + Math.sin(a) * LAKE.rz * spread,
    };
  }

  private nearPier(x: number, z: number, clear: number): boolean {
    return TEAMS.some(
      (team) => Math.hypot(x - PIERS[team].x, z - PIERS[team].z) < clear,
    );
  }

  private buildLand(): void {
    const ground = new THREE.Shape();
    ground.moveTo(-LAND.ground, -LAND.ground);
    ground.lineTo(LAND.ground, -LAND.ground);
    ground.lineTo(LAND.ground, LAND.ground);
    ground.lineTo(-LAND.ground, LAND.ground);
    ground.lineTo(-LAND.ground, -LAND.ground);
    ground.holes.push(this.ellipse(new THREE.Path(), LAND.shore));
    const grass = new THREE.Mesh(
      new THREE.ShapeGeometry(ground, LAND.curve).rotateX(-QUARTER_TURN),
      soft(PALETTE.grass),
    );
    grass.position.y = LAND.groundY;
    grass.receiveShadow = true;
    const sandShape = this.ellipse(new THREE.Shape(), LAND.shore);
    sandShape.holes.push(this.ellipse(new THREE.Path(), -LAND.sandInner));
    const sand = new THREE.Mesh(
      new THREE.ShapeGeometry(sandShape, LAND.curve).rotateX(-QUARTER_TURN),
      soft(PALETTE.sand),
    );
    sand.receiveShadow = true;
    const bottom = new THREE.Mesh(
      new THREE.CircleGeometry(1, LAND.circle).rotateX(-QUARTER_TURN),
      soft(PALETTE.bottom),
    );
    bottom.scale.set(LAKE.rx, 1, LAKE.rz);
    bottom.position.set(LAKE.cx, LAND.bottomY, LAKE.cz);
    this.scene.add(grass, sand, bottom);
    for (let i = 0; i < LAND.hills; i++) {
      const p = this.ringPoint(between(LAND.hillMin, LAND.hillMax));
      if (Math.hypot(p.x, p.z) > LAND.hillClear) {
        const hill = blob(
          soft(pick(Object.values(PALETTE.hills), i) ?? PALETTE.grass),
          {
            sx: between(LAND.hillW.min, LAND.hillW.max),
            sy: between(LAND.hillH.min, LAND.hillH.max),
            sz: between(LAND.hillD.min, LAND.hillD.max),
            x: p.x,
            y: LAND.hillY,
            z: p.z,
          },
          true,
        );
        hill.castShadow = false;
        this.scene.add(hill);
      }
    }
    const pebble = soft(PALETTE.pebble);
    for (let i = 0; i < LAND.pebbles; i++) {
      const p = this.ringPoint(between(LAND.pebbleMin, LAND.pebbleMax));
      if (!this.nearPier(p.x, p.z, LAND.pebbleClear)) {
        const w = between(LAND.pebbleW.min, LAND.pebbleW.max);
        this.scene.add(
          blob(
            pebble,
            {
              sx: w,
              sy: between(LAND.pebbleH.min, LAND.pebbleH.max),
              sz: w,
              x: p.x,
              z: p.z,
            },
            true,
          ),
        );
      }
    }
  }

  private buildPlants(): void {
    const trunk = soft(PALETTE.trunk);
    const trunkGeometry = new THREE.CapsuleGeometry(
      LAND.trunk.radius,
      LAND.trunk.length,
      LAND.trunk.caps,
      LAND.trunk.sides,
    );
    for (let i = 0; i < LAND.trees; i++) {
      const p = this.ringPoint(between(LAND.treeMin, LAND.treeMax));
      if (this.nearPier(p.x, p.z, LAND.treeClear)) {
        continue;
      }
      const tree = new THREE.Group();
      const stem = new THREE.Mesh(trunkGeometry, trunk);
      stem.position.y = LAND.trunk.y;
      const crown = felt(
        Math.random() < LAND.blossomChance
          ? PALETTE.blossom
          : (pick(Object.values(PALETTE.crowns), i) ?? PALETTE.grass),
      );
      tree.add(
        stem,
        blob(crown, LAND.crownA, true),
        blob(
          crown,
          {
            ...LAND.crownB,
            x: between(-LAND.crownJitter, LAND.crownJitter),
            z: between(-LAND.crownJitter, LAND.crownJitter),
          },
          true,
        ),
      );
      tree.position.set(p.x, 0, p.z);
      tree.scale.setScalar(between(LAND.treeScale.min, LAND.treeScale.max));
      this.scene.add(tree);
    }
    const stem = new THREE.CapsuleGeometry(
      LAND.reedStem.radius,
      LAND.reedStem.length,
      LAND.reedStem.caps,
      LAND.reedStem.sides,
    );
    const head = new THREE.CapsuleGeometry(
      LAND.reedHead.radius,
      LAND.reedHead.length,
      LAND.reedHead.caps,
      LAND.reedHead.sides,
    );
    const reedMaterial = soft(PALETTE.reed);
    const headMaterial = felt(PALETTE.reedHead);
    for (let i = 0; i < LAND.reedSpots; i++) {
      const p = this.ringPoint(LAND.reedEdge);
      if (this.nearPier(p.x, p.z, LAND.reedClear)) {
        continue;
      }
      for (let j = 0; j < LAND.reedsPerSpot; j++) {
        const reed = new THREE.Group();
        const s = new THREE.Mesh(stem, reedMaterial);
        s.position.y = LAND.reedStem.y;
        const h = new THREE.Mesh(head, headMaterial);
        h.position.y = LAND.reedHead.y;
        reed.add(s, h);
        reed.position.set(
          p.x + between(-LAND.reedSpread, LAND.reedSpread),
          LAND.reedY,
          p.z + between(-LAND.reedSpread, LAND.reedSpread),
        );
        reed.scale.setScalar(between(LAND.reedScale.min, LAND.reedScale.max));
        this.reeds.push({ group: reed, phase: between(0, TAU) });
        this.scene.add(reed);
      }
    }
    const pad = felt(PALETTE.pad);
    const lily = felt(PALETTE.lily);
    const padGeometry = new THREE.CylinderGeometry(
      LAND.padRadius,
      LAND.padRadius,
      LAND.padHeight,
      LAND.padSides,
      1,
      false,
      LAND.padNotch,
      TAU - LAND.padNotch * HALVES,
    );
    for (let i = 0; i < LAND.pads; i++) {
      const x = LAKE.cx + between(-LAKE.rx, LAKE.rx);
      const z = LAKE.cz + between(-LAKE.rz, LAKE.rz);
      if (
        !inLake({ x, z }, LAND.padMargin) ||
        this.nearPier(x, z, LAND.padClear)
      ) {
        continue;
      }
      const mesh = new THREE.Mesh(padGeometry, pad);
      mesh.position.set(x, HEIGHTS.water + LAND.padLift, z);
      mesh.scale.setScalar(between(LAND.padScale.min, LAND.padScale.max));
      mesh.rotation.y = between(0, TAU);
      this.scene.add(mesh);
      if (Math.random() < LAND.lilyChance) {
        this.scene.add(
          blob(
            lily,
            { ...LAND.lily, x, y: HEIGHTS.water + LAND.lily.y, z },
            true,
          ),
        );
      }
    }
  }

  private buildClouds(): void {
    const material = new THREE.MeshStandardMaterial({
      color: PALETTE.cloud,
      roughness: 1,
      emissive: PALETTE.cloudGlow,
      emissiveIntensity: LAND.cloudGlow,
      fog: false,
    });
    for (let i = 0; i < LAND.clouds; i++) {
      const group = new THREE.Group();
      for (let j = 0; j < LAND.cloudPuffs; j++) {
        const puff = blob(
          material,
          {
            sx: between(LAND.cloudW.min, LAND.cloudW.max),
            sy: between(LAND.cloudH.min, LAND.cloudH.max),
            sz: between(LAND.cloudD.min, LAND.cloudD.max),
            x: j * LAND.cloudGap - LAND.cloudShift,
            y: between(-1, HALVES),
            z: between(-HALVES, HALVES),
          },
          true,
        );
        puff.castShadow = false;
        group.add(puff);
      }
      group.position.set(
        between(-LAND.cloudX, LAND.cloudX),
        between(LAND.cloudY.min, LAND.cloudY.max),
        between(LAND.cloudZ.min, LAND.cloudZ.max),
      );
      this.clouds.push({
        group,
        speed: between(LAND.cloudSpeed.min, LAND.cloudSpeed.max),
      });
      this.scene.add(group);
    }
  }
}
