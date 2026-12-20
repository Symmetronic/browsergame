import {
  Cosmetic,
  Slot,
  type Outfit,
} from "#/src/games/cat-pier/game/cosmetics.ts";
import { BIG_VALUE, SPECIES, Team } from "#/src/games/cat-pier/game/tuning.ts";
import * as THREE from "three";

export interface Shape {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}

const SEGMENTS = {
  hiW: 28,
  hiH: 20,
  loW: 16,
  loH: 12,
  ring: 40,
  cone: 16,
  small: 10,
} as const;
const MATERIAL = {
  feltRoughness: 0.95,
  sheenRoughness: 0.55,
  softRoughness: 0.92,
  glossy: 0.3,
  metal: 0.6,
  metalRoughness: 0.35,
} as const;
const SHELL = {
  length: 0.05,
  layers: 6,
  colorBase: 0.85,
  colorGain: 0.25,
} as const;
const HALVES = 2;
const QUARTER_TURN = Math.PI / HALVES;
const TAU = Math.PI * HALVES;
const WHITE = 0xffffff;
const BLACK = 0x000000;

const geometries = new Set<THREE.BufferGeometry>();

function keep<T extends THREE.BufferGeometry>(geometry: T): T {
  geometries.add(geometry);
  return geometry;
}

export function disposeModels(): void {
  for (const geometry of geometries) {
    geometry.dispose();
  }
  geometries.clear();
}

const SPHERE = keep(new THREE.SphereGeometry(1, SEGMENTS.hiW, SEGMENTS.hiH));
const SPHERE_LO = keep(new THREE.SphereGeometry(1, SEGMENTS.loW, SEGMENTS.loH));

export function felt(
  color: number,
  emissive: number = BLACK,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: MATERIAL.feltRoughness,
    metalness: 0,
    sheen: 1,
    sheenRoughness: MATERIAL.sheenRoughness,
    sheenColor: new THREE.Color(WHITE),
    emissive,
  });
}

export function soft(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: MATERIAL.softRoughness,
    metalness: 0,
  });
}

function glossy(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: MATERIAL.glossy,
    metalness: 0,
  });
}

function metal(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: MATERIAL.metalRoughness,
    metalness: MATERIAL.metal,
  });
}

export function blob(
  material: THREE.Material,
  shape: Shape,
  low = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(low ? SPHERE_LO : SPHERE, material);
  mesh.scale.set(shape.sx, shape.sy, shape.sz);
  mesh.position.set(shape.x ?? 0, shape.y ?? 0, shape.z ?? 0);
  mesh.castShadow = true;
  return mesh;
}

function fuzzy(
  material: THREE.MeshPhysicalMaterial,
  shape: Shape,
  length: number = SHELL.length,
  layers: number = SHELL.layers,
): THREE.Mesh {
  const mesh = blob(material, shape);
  const base = material.color;
  for (let i = 0; i < layers; i++) {
    const k = (i + 1) / layers;
    const shell = new THREE.Mesh(
      SPHERE_LO,
      new THREE.MeshStandardMaterial({
        color: base
          .clone()
          .multiplyScalar(SHELL.colorBase + SHELL.colorGain * k),
        roughness: 1,
        transparent: true,
        opacity: (1 - k) * SHELL.colorBase,
        depthWrite: false,
      }),
    );
    shell.scale.setScalar(1 + length * k);
    mesh.add(shell);
  }
  return mesh;
}

function cone(
  material: THREE.Material,
  radius: number,
  height: number,
  sides: number = SEGMENTS.cone,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    keep(new THREE.ConeGeometry(radius, height, sides)),
    material,
  );
  mesh.castShadow = true;
  return mesh;
}

function cylinder(
  material: THREE.Material,
  top: number,
  bottom: number,
  height: number,
  sides: number = SEGMENTS.small,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(top, bottom, height, sides)),
    material,
  );
  mesh.castShadow = true;
  return mesh;
}

function ring(
  material: THREE.Material,
  spec: { readonly radius: number; readonly tube: number; readonly y: number },
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    keep(
      new THREE.TorusGeometry(
        spec.radius,
        spec.tube,
        SEGMENTS.small,
        SEGMENTS.ring,
      ),
    ),
    material,
  );
  mesh.rotation.x = QUARTER_TURN;
  mesh.position.y = spec.y;
  return mesh;
}

interface Fur {
  readonly main: number;
  readonly dark: number;
}

const FURS: Readonly<Record<string, Fur>> = {
  [Team.Red]: { main: 0xf0a35e, dark: 0xc9773a },
  [Team.Blue]: { main: 0xa9a9b4, dark: 0x7c7c88 },
  [Cosmetic.Snow]: { main: 0xf7f3ec, dark: 0xd9d2c6 },
  [Cosmetic.Midnight]: { main: 0x4a4550, dark: 0x2e2a33 },
  [Cosmetic.Calico]: { main: 0xf6ead6, dark: 0x5a4a44 },
};

const COLORS = {
  cream: 0xfaf0e0,
  pink: 0xf4a7b4,
  rod: 0x8a5a3a,
  reel: 0xe8e0d0,
  red: 0xd94f5c,
  blue: 0x4f8ad9,
  gold: 0xf2c14e,
  goldGlow: 0x553300,
  flower: 0xffb3c8,
  leaf: 0x7fbf6a,
  scarf: 0xd8434e,
  bow: 0x5b6ee1,
  bell: 0xf3c64a,
  patch: 0xe8964a,
  beanie: 0x6fb0d9,
  santa: 0xd8343f,
  gullWhite: 0xfbfaf6,
  gullGrey: 0xa9b3bf,
  beak: 0xf5a03a,
  wingTip: 0x4b4f58,
  eye: 0x1d1d24,
  post: 0x9b6b46,
} as const;

export const TEAM_COLORS: Readonly<Record<Team, number>> = {
  [Team.Red]: COLORS.red,
  [Team.Blue]: COLORS.blue,
};

const CAT = {
  torso: { sx: 0.42, sy: 0.46, sz: 0.4, y: 0.42 },
  belly: { sx: 0.3, sy: 0.32, sz: 0.2, y: 0.38, z: -0.25 },
  hips: { sx: 0.47, sy: 0.3, sz: 0.45, y: 0.22, z: 0.04 },
  head: { x: 0, y: 0.98, z: -0.05 },
  skull: { sx: 0.36, sy: 0.32, sz: 0.33 },
  cheek: { sx: 0.2, sy: 0.16, sz: 0.18, x: 0.22, y: -0.1, z: -0.08 },
  ear: {
    x: 0.2,
    y: 0.26,
    z: 0.02,
    tilt: 0.28,
    radius: 0.13,
    height: 0.26,
    innerRadius: 0.08,
    innerHeight: 0.18,
    innerY: -0.02,
    innerZ: -0.05,
  },
  arm: { sx: 0.11, sy: 0.11, sz: 0.26, x: 0.17, y: 0.55, z: -0.42, tilt: 0.5 },
  paw: { sx: 0.09, sy: 0.08, sz: 0.09, x: 0.12, y: 0.5, z: -0.64 },
  fuzz: { torso: 0.12, hips: 0.1, skull: 0.14, tail: 0.5, tailLayers: 2 },
  tail: { segments: 24, radius: 0.09, taper: 0.0016, darkFrom: 19 },
  rod: {
    x: 0.05,
    y: 0.5,
    z: -0.62,
    tilt: -0.85,
    roll: -0.08,
    length: 2.4,
    tipRadius: 0.012,
    baseRadius: 0.03,
    sides: 8,
    lift: 1.0,
    tip: 2.2,
  },
  grip: { radius: 0.04, length: 0.3, y: -0.05 },
  reel: { radius: 0.06, width: 0.05, x: 0.07, y: 0.15 },
  patchA: { sx: 0.22, sy: 0.2, sz: 0.12, x: -0.18, y: 0.55, z: 0.3 },
  patchB: { sx: 0.16, sy: 0.14, sz: 0.1, x: 0.16, y: 0.1, z: 0.22 },
  patchC: { sx: 0.18, sy: 0.16, sz: 0.14, x: 0.2, y: 0.3, z: 0.25 },
} as const;

const WEAR = {
  beanie: { sx: 0.37, sy: 0.24, sz: 0.35, y: 0.12 },
  pom: { sx: 0.09, sy: 0.09, sz: 0.09, y: 0.36 },
  brim: { radius: 0.32, tube: 0.06, y: 0.12 },
  crown: {
    radius: 0.2,
    height: 0.16,
    y: 0.33,
    spikes: 5,
    spikeRadius: 0.04,
    spikeHeight: 0.1,
    spikeY: 0.1,
  },
  flowerRing: { radius: 0.27, tube: 0.035, y: 0.22 },
  flowers: 7,
  flower: { sx: 0.06, sy: 0.05, sz: 0.06 },
  santa: { radius: 0.3, height: 0.5, y: 0.38, tilt: 0.35 },
  santaPom: { sx: 0.08, sy: 0.08, sz: 0.08, x: 0, y: 0.6, z: 0.14 },
  collar: { radius: 0.27, tube: 0.05, y: 0.76 },
  neckZ: -0.02,
  scarfTail: { sx: 0.08, sy: 0.2, sz: 0.04, x: 0.15, y: 0.6, z: 0.2 },
  bowWing: { radius: 0.07, height: 0.14, x: 0.07, y: 0.74, z: -0.3 },
  bell: { sx: 0.06, sy: 0.06, sz: 0.06, y: 0.68, z: -0.3 },
} as const;

const CAT_MOTION = {
  headSway: 0.7,
  headTilt: 0.05,
  tailRate: 1.6,
  tailExcite: 3,
  tailPhase: 0.6,
  tailBase: 0.03,
  tailGain: 0.1,
  tailX: 0.24,
  tailCurl: 3,
  tailCurlSize: 0.12,
  tailFlick: 0.12,
  tailY: 0.12,
  tailRise: 0.78,
  tailZ: 0.46,
  tailBend: 2.4,
  tailBendSize: 0.16,
  rodExcite: 0.25,
  rodShake: 9,
  rodShakeSize: 0.03,
} as const;

function santaHat(): THREE.Group {
  const hat = new THREE.Group();
  const tip = cone(felt(COLORS.santa), WEAR.santa.radius, WEAR.santa.height);
  tip.position.y = WEAR.santa.y;
  tip.rotation.x = WEAR.santa.tilt;
  hat.add(
    tip,
    ring(felt(COLORS.cream), WEAR.brim),
    blob(felt(COLORS.cream), WEAR.santaPom, true),
  );
  return hat;
}

function flowerCrown(): THREE.Group {
  const hat = new THREE.Group();
  hat.add(ring(felt(COLORS.leaf), WEAR.flowerRing));
  for (let i = 0; i < WEAR.flowers; i++) {
    const a = (i / WEAR.flowers) * TAU;
    hat.add(
      blob(
        felt(COLORS.flower),
        {
          ...WEAR.flower,
          x: Math.cos(a) * WEAR.flowerRing.radius,
          y: WEAR.flowerRing.y,
          z: Math.sin(a) * WEAR.flowerRing.radius,
        },
        true,
      ),
    );
  }
  return hat;
}

function royalCrown(): THREE.Group {
  const hat = new THREE.Group();
  const gold = metal(COLORS.gold);
  const band = new THREE.Mesh(
    keep(
      new THREE.CylinderGeometry(
        WEAR.crown.radius,
        WEAR.crown.radius,
        WEAR.crown.height,
        SEGMENTS.loW,
        1,
        true,
      ),
    ),
    gold,
  );
  band.position.y = WEAR.crown.y;
  hat.add(band);
  for (let i = 0; i < WEAR.crown.spikes; i++) {
    const a = (i / WEAR.crown.spikes) * TAU;
    const spike = cone(
      gold,
      WEAR.crown.spikeRadius,
      WEAR.crown.spikeHeight,
      SEGMENTS.small,
    );
    spike.position.set(
      Math.cos(a) * WEAR.crown.radius,
      WEAR.crown.y + WEAR.crown.spikeY,
      Math.sin(a) * WEAR.crown.radius,
    );
    hat.add(spike);
  }
  return hat;
}

function hatFor(outfit: Outfit, santa: boolean): THREE.Group {
  const hat = outfit[Slot.Hat];
  if (santa) {
    return santaHat();
  }
  if (hat === Cosmetic.Beanie) {
    const group = new THREE.Group();
    group.add(
      blob(felt(COLORS.beanie), WEAR.beanie),
      blob(felt(COLORS.cream), WEAR.pom, true),
    );
    return group;
  }
  if (hat === Cosmetic.FlowerCrown) {
    return flowerCrown();
  }
  return hat === Cosmetic.Crown ? royalCrown() : new THREE.Group();
}

function neckFor(outfit: Outfit): THREE.Group {
  const neck = new THREE.Group();
  neck.position.z = WEAR.neckZ;
  const item = outfit[Slot.Neck];
  if (item === Cosmetic.Scarf) {
    neck.add(
      ring(felt(COLORS.scarf), WEAR.collar),
      blob(felt(COLORS.scarf), WEAR.scarfTail, true),
    );
  } else if (item === Cosmetic.BowTie) {
    for (const side of [-1, 1]) {
      const wing = cone(
        felt(COLORS.bow),
        WEAR.bowWing.radius,
        WEAR.bowWing.height,
        SEGMENTS.small,
      );
      wing.rotation.z = side * QUARTER_TURN;
      wing.position.set(side * WEAR.bowWing.x, WEAR.bowWing.y, WEAR.bowWing.z);
      neck.add(wing);
    }
  } else if (item === Cosmetic.Bell) {
    neck.add(
      ring(felt(COLORS.red), WEAR.collar),
      blob(metal(COLORS.bell), WEAR.bell, true),
    );
  }
  return neck;
}

export class Cat {
  public readonly group = new THREE.Group();
  public readonly tip = new THREE.Object3D();
  private readonly head = new THREE.Group();
  private readonly rod = new THREE.Group();
  private readonly tail: THREE.Mesh[] = [];

  public constructor(team: Team, outfit: Outfit, santa: boolean) {
    const fur = FURS[outfit[Slot.Fur] ?? team] ??
      FURS[team] ?? { main: COLORS.cream, dark: COLORS.rod };
    const body = felt(fur.main);
    const dark = felt(fur.dark);
    const cream = felt(COLORS.cream);
    this.head.position.set(CAT.head.x, CAT.head.y, CAT.head.z);
    this.head.add(fuzzy(body, CAT.skull, CAT.fuzz.skull));
    for (const side of [-1, 1]) {
      this.head.add(blob(body, { ...CAT.cheek, x: side * CAT.cheek.x }, true));
      const ear = new THREE.Group();
      ear.position.set(side * CAT.ear.x, CAT.ear.y, CAT.ear.z);
      ear.rotation.z = -side * CAT.ear.tilt;
      const inner = cone(
        felt(COLORS.pink),
        CAT.ear.innerRadius,
        CAT.ear.innerHeight,
        SEGMENTS.small,
      );
      inner.position.set(0, CAT.ear.innerY, CAT.ear.innerZ);
      ear.add(cone(body, CAT.ear.radius, CAT.ear.height), inner);
      this.head.add(ear);
      const arm = blob(body, { ...CAT.arm, x: side * CAT.arm.x }, true);
      arm.rotation.x = CAT.arm.tilt;
      this.group.add(
        arm,
        blob(cream, { ...CAT.paw, x: side * CAT.paw.x }, true),
      );
    }
    this.head.add(hatFor(outfit, santa));
    if (outfit[Slot.Fur] === Cosmetic.Calico) {
      const patch = felt(COLORS.patch);
      this.group.add(
        blob(dark, CAT.patchA, true),
        blob(patch, CAT.patchB, true),
        blob(patch, CAT.patchC, true),
      );
    }
    for (let i = 0; i < CAT.tail.segments; i++) {
      const r = CAT.tail.radius - i * CAT.tail.taper;
      const segment = fuzzy(
        i >= CAT.tail.darkFrom ? dark : body,
        { sx: r, sy: r, sz: r },
        CAT.fuzz.tail,
        CAT.fuzz.tailLayers,
      );
      this.tail.push(segment);
      this.group.add(segment);
    }
    this.rod.position.set(CAT.rod.x, CAT.rod.y, CAT.rod.z);
    this.rod.rotation.set(CAT.rod.tilt, 0, CAT.rod.roll);
    const stick = cylinder(
      soft(COLORS.rod),
      CAT.rod.tipRadius,
      CAT.rod.baseRadius,
      CAT.rod.length,
      CAT.rod.sides,
    );
    stick.position.y = CAT.rod.lift;
    const grip = cylinder(
      felt(TEAM_COLORS[team]),
      CAT.grip.radius,
      CAT.grip.radius,
      CAT.grip.length,
    );
    grip.position.y = CAT.grip.y;
    const reel = cylinder(
      soft(COLORS.reel),
      CAT.reel.radius,
      CAT.reel.radius,
      CAT.reel.width,
      SEGMENTS.cone,
    );
    reel.rotation.z = QUARTER_TURN;
    reel.position.set(CAT.reel.x, CAT.reel.y, 0);
    this.tip.position.y = CAT.rod.tip;
    this.rod.add(stick, grip, reel, this.tip);
    this.group.add(
      fuzzy(body, CAT.torso, CAT.fuzz.torso),
      blob(cream, CAT.belly, true),
      fuzzy(body, CAT.hips, CAT.fuzz.hips),
      this.head,
      this.rod,
      neckFor(outfit),
    );
  }

  public animate(t: number, excite: number): void {
    this.head.rotation.z =
      Math.sin(t * CAT_MOTION.headSway) * CAT_MOTION.headTilt;
    const last = this.tail.length - 1;
    this.tail.forEach((segment, i) => {
      const k = i / last;
      const wave = Math.sin(
        t * (CAT_MOTION.tailRate + excite * CAT_MOTION.tailExcite) -
          i * CAT_MOTION.tailPhase,
      );
      const sway =
        wave * (CAT_MOTION.tailBase + CAT_MOTION.tailGain * k) * (1 + excite);
      segment.position.set(
        CAT_MOTION.tailX +
          sway * k +
          Math.sin(k * CAT_MOTION.tailCurl) * CAT_MOTION.tailCurlSize +
          k * k * k * CAT_MOTION.tailFlick,
        CAT_MOTION.tailY + k * CAT_MOTION.tailRise,
        CAT_MOTION.tailZ +
          Math.sin(k * CAT_MOTION.tailBend) * CAT_MOTION.tailBendSize,
      );
    });
    this.rod.rotation.x =
      CAT.rod.tilt -
      excite * CAT_MOTION.rodExcite +
      Math.sin(t * CAT_MOTION.rodShake) * CAT_MOTION.rodShakeSize * excite;
  }
}

const GULL = {
  post: { radius: 0.12, length: 1.4, y: -0.25, caps: 6, sides: 12 },
  birdY: 0.55,
  body: { sx: 0.24, sy: 0.24, sz: 0.33, y: 0.26 },
  head: { x: 0, y: 0.56, z: 0.16 },
  skull: { sx: 0.17, sy: 0.16, sz: 0.17 },
  fuzz: 0.1,
  beak: {
    y: -0.03,
    z: 0.16,
    upperRadius: 0.055,
    upperLength: 0.2,
    upperZ: 0.08,
    lowerRadius: 0.04,
    lowerLength: 0.12,
    lowerY: -0.035,
    lowerZ: 0.04,
  },
  eye: { sx: 0.045, sy: 0.05, sz: 0.03, x: 0.1, y: 0.05, z: 0.12 },
  pupil: { sx: 0.026, sy: 0.03, sz: 0.02, x: 0.105, y: 0.05, z: 0.145 },
  brow: { sx: 0.05, sy: 0.012, sz: 0.02, x: 0.1, y: 0.11, z: 0.13, tilt: 0.35 },
  wing: { x: 0.22, y: 0.34 },
  wingShape: { sx: 0.07, sy: 0.17, sz: 0.32, y: -0.08, z: -0.04 },
  wingTip: { sx: 0.05, sy: 0.1, sz: 0.12, y: -0.14, z: -0.3 },
  tail: { sx: 0.12, sy: 0.05, sz: 0.16, y: 0.18, z: -0.36 },
  leg: { sx: 0.04, sy: 0.1, sz: 0.04, x: 0.08, y: 0.02, z: 0.02 },
} as const;

const GULL_MOTION = {
  talkNod: 9,
  talkNodSize: 0.12,
  talkTilt: -0.1,
  idleNod: 0.8,
  idleNodSize: 0.05,
  talkTurn: 3,
  talkTurnSize: 0.15,
  idleTurn: 0.4,
  idleTurnSize: 0.3,
  beak: 14,
  beakOpen: 0.5,
  flap: 18,
  flapSize: 0.9,
} as const;

export class Gull {
  public readonly group = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly lower: THREE.Mesh;
  private readonly wings: THREE.Group[] = [];

  public constructor() {
    const post = new THREE.Mesh(
      keep(
        new THREE.CapsuleGeometry(
          GULL.post.radius,
          GULL.post.length,
          GULL.post.caps,
          GULL.post.sides,
        ),
      ),
      soft(COLORS.post),
    );
    post.position.y = GULL.post.y;
    post.castShadow = true;
    const bird = new THREE.Group();
    bird.position.y = GULL.birdY;
    const white = felt(COLORS.gullWhite);
    const grey = felt(COLORS.gullGrey);
    const orange = felt(COLORS.beak);
    this.head.position.set(GULL.head.x, GULL.head.y, GULL.head.z);
    const beak = new THREE.Group();
    beak.position.set(0, GULL.beak.y, GULL.beak.z);
    const upper = cone(orange, GULL.beak.upperRadius, GULL.beak.upperLength);
    upper.rotation.x = QUARTER_TURN;
    upper.position.z = GULL.beak.upperZ;
    this.lower = cone(
      orange,
      GULL.beak.lowerRadius,
      GULL.beak.lowerLength,
      SEGMENTS.small,
    );
    this.lower.rotation.x = QUARTER_TURN;
    this.lower.position.set(0, GULL.beak.lowerY, GULL.beak.lowerZ);
    beak.add(upper, this.lower);
    this.head.add(fuzzy(white, GULL.skull, GULL.fuzz), beak);
    for (const side of [-1, 1]) {
      const brow = blob(grey, { ...GULL.brow, x: side * GULL.brow.x }, true);
      brow.rotation.z = side * GULL.brow.tilt;
      this.head.add(
        blob(felt(WHITE), { ...GULL.eye, x: side * GULL.eye.x }, true),
        blob(
          glossy(COLORS.eye),
          { ...GULL.pupil, x: side * GULL.pupil.x },
          true,
        ),
        brow,
      );
      bird.add(blob(orange, { ...GULL.leg, x: side * GULL.leg.x }, true));
      const wing = new THREE.Group();
      wing.position.set(side * GULL.wing.x, GULL.wing.y, 0);
      wing.add(
        blob(grey, GULL.wingShape),
        blob(felt(COLORS.wingTip), GULL.wingTip, true),
      );
      this.wings.push(wing);
      bird.add(wing);
    }
    bird.add(
      fuzzy(white, GULL.body, GULL.fuzz),
      this.head,
      blob(grey, GULL.tail, true),
    );
    this.group.add(post, bird);
  }

  public animate(t: number, talking: boolean, flapping: boolean): void {
    this.head.rotation.x = talking
      ? Math.sin(t * GULL_MOTION.talkNod) * GULL_MOTION.talkNodSize +
        GULL_MOTION.talkTilt
      : Math.sin(t * GULL_MOTION.idleNod) * GULL_MOTION.idleNodSize;
    this.head.rotation.y = talking
      ? Math.sin(t * GULL_MOTION.talkTurn) * GULL_MOTION.talkTurnSize
      : Math.sin(t * GULL_MOTION.idleTurn) * GULL_MOTION.idleTurnSize;
    this.lower.rotation.x =
      QUARTER_TURN +
      (talking
        ? Math.abs(Math.sin(t * GULL_MOTION.beak)) * GULL_MOTION.beakOpen
        : 0);
    const flap = flapping
      ? Math.sin(t * GULL_MOTION.flap) * GULL_MOTION.flapSize
      : 0;
    this.wings.forEach((wing, i) => {
      wing.rotation.set(0, 0, i === 0 ? -flap : flap);
    });
  }
}

const FISH = {
  body: { sx: 0.45, sy: 0.55, sz: 1.1 },
  belly: { sx: 0.38, sy: 0.35, sz: 0.85, y: -0.2, z: 0.05 },
  tailZ: -1.0,
  fin: { sx: 0.08, sy: 0.32, sz: 0.32, y: 0.18, z: -0.25, tilt: 0.6 },
  dorsal: { sx: 0.06, sy: 0.25, sz: 0.4, y: 0.5, z: -0.1 },
  eye: { sx: 0.14, sy: 0.16, sz: 0.12, x: 0.34, y: 0.12, z: 0.6 },
  pupil: { sx: 0.08, sy: 0.1, sz: 0.07, x: 0.42, y: 0.13, z: 0.66 },
  finShade: 0.8,
  glow: 0.4,
} as const;

function scaled(shape: Shape, s: number, side = 1): Shape {
  return {
    sx: shape.sx * s,
    sy: shape.sy * s,
    sz: shape.sz * s,
    x: (shape.x ?? 0) * s * side,
    y: (shape.y ?? 0) * s,
    z: (shape.z ?? 0) * s,
  };
}

export class FishModel {
  public readonly group = new THREE.Group();
  public readonly tail = new THREE.Group();

  public constructor(species: number) {
    this.group.rotation.order = "YXZ";
    const kind = SPECIES[species] ?? SPECIES[0];
    if (kind === undefined) {
      return;
    }
    const s = kind.size;
    const big = kind.value >= BIG_VALUE;
    const body = felt(kind.color, big ? COLORS.goldGlow : BLACK);
    body.emissiveIntensity = big ? FISH.glow : 0;
    const fin = felt(
      new THREE.Color(kind.color).multiplyScalar(FISH.finShade).getHex(),
    );
    this.tail.position.z = FISH.tailZ * s;
    for (const side of [-1, 1]) {
      const finMesh = blob(
        fin,
        { ...scaled(FISH.fin, s), y: side * FISH.fin.y * s },
        true,
      );
      finMesh.rotation.x = side * FISH.fin.tilt;
      this.tail.add(finMesh);
      this.group.add(
        blob(felt(WHITE), scaled(FISH.eye, s, side), true),
        blob(glossy(COLORS.eye), scaled(FISH.pupil, s, side), true),
      );
    }
    this.group.add(
      blob(body, scaled(FISH.body, s)),
      blob(felt(kind.belly), scaled(FISH.belly, s), true),
      this.tail,
      blob(fin, scaled(FISH.dorsal, s), true),
    );
  }
}
