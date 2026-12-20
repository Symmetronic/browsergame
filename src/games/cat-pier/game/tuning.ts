export const LAKE = { cx: 0, cz: -24, rx: 34, rz: 24 } as const;

export const HEIGHTS = {
  water: -0.15,
  fish: -0.45,
  dock: 0.32,
  jump: 1.2,
} as const;

export enum Team {
  Red = "red",
  Blue = "blue",
}

export const TEAMS: readonly Team[] = [Team.Red, Team.Blue];

export const PIERS: Readonly<
  Record<Team, { readonly x: number; readonly z: number; readonly yaw: number }>
> = {
  [Team.Red]: { x: -6, z: -3.4, yaw: 0.22 },
  [Team.Blue]: { x: 6, z: -3.4, yaw: -0.22 },
};

export const CAMERA = { side: 0.9, up: 1.7, back: 3.0 } as const;

export const MATCH = {
  rounds: 3,
  roundSeconds: 120,
  shopSeconds: 45,
  countdownSeconds: 3,
  fishPerTeam: 9,
  minFishDistance: 3,
  maxFishDistance: 20,
} as const;

export const FEEL = {
  defaultWindowMs: 200,
  pairFactor: 4,
  pairFloorMs: 650,
  qualityFactor: 3,
  strikeFactor: 2.5,
  castFloor: 6,
  castSpan: 18,
  longRodBonus: 7,
  swipeFullSpeed: 2.2,
  castScatter: 3.5,
  flightSeconds: 0.8,
  backSeconds: 0.5,
  baitRadius: 7,
  lureBaitRadius: 11,
  biteDistance: 0.7,
  biteSeconds: 1.0,
  nibbleMin: 0.5,
  nibbleMax: 1.2,
  lureNibbleFactor: 0.5,
  maxNibbles: 2,
  noBiteHintSeconds: 4.5,
  noteLeadMs: 1700,
  doubleEvery: 6,
  doubleGapFactor: 1.4,
  noteRounds: 2,
  missTension: 0.2,
  strongLineFactor: 0.55,
  strayTension: 0.04,
  hitRelief: 0.06,
  lostTensionPerSecond: 0.2,
  trackRelief: 0.03,
  trackAngle: 0.3,
  fightSway: 0.7,
  fightMinDistance: 2.2,
  fightRetargetMin: 0.9,
  fightRetargetMax: 2.2,
  noteEndGraceMs: 600,
  lightsPull: 0.6,
  lightsRadius: 12,
  snowSeconds: 6,
  idleLineSeconds: 25,
  gullCooldownMs: 4000,
} as const;

export interface Species {
  readonly name: string;
  readonly color: number;
  readonly belly: number;
  readonly size: number;
  readonly speed: number;
  readonly value: number;
  readonly weight: number;
  readonly notes: number;
  readonly tempoMs: number;
  readonly wiggle: number;
  readonly voice: Voice;
}

export enum Voice {
  Gull = "gull",
  Fish = "fish",
  Small = "small",
}

export const SPECIES: readonly Species[] = [
  {
    name: "Minnow",
    color: 0xb9d3e0,
    belly: 0xf4f1e8,
    size: 0.3,
    speed: 1.3,
    value: 1,
    weight: 36,
    notes: 4,
    tempoMs: 560,
    wiggle: 0.35,
    voice: Voice.Small,
  },
  {
    name: "Perch",
    color: 0x9cc46a,
    belly: 0xf3eccb,
    size: 0.4,
    speed: 1.2,
    value: 3,
    weight: 30,
    notes: 5,
    tempoMs: 520,
    wiggle: 0.45,
    voice: Voice.Fish,
  },
  {
    name: "Trout",
    color: 0xe69a8a,
    belly: 0xfde7dc,
    size: 0.5,
    speed: 1.5,
    value: 6,
    weight: 24,
    notes: 6,
    tempoMs: 480,
    wiggle: 0.6,
    voice: Voice.Fish,
  },
  {
    name: "Golden Carp",
    color: 0xf7c04a,
    belly: 0xfff0c2,
    size: 0.62,
    speed: 1.8,
    value: 15,
    weight: 10,
    notes: 8,
    tempoMs: 440,
    wiggle: 0.8,
    voice: Voice.Fish,
  },
];

export const RARE_VALUE = 6;

export const BIG_VALUE = 15;
