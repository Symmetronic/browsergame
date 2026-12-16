export enum Style {
  Gears = "gears",
  Goo = "goo",
}

export enum Role {
  Runner = "runner",
  Shooter = "shooter",
  Tank = "tank",
}

export enum Kind {
  Skitter = "skitter",
  Spitter = "spitter",
  Crusher = "crusher",
  Gooling = "gooling",
  Glider = "glider",
  Lancer = "lancer",
  Walker = "walker",
}

export enum Attack {
  Bite = "bite",
  Glob = "glob",
  Bolt = "bolt",
  Beam = "beam",
  Plasma = "plasma",
}

export enum Card {
  PlatedHulls = "plated-hulls",
  ServoLegs = "servo-legs",
  TurretGrid = "turret-grid",
  Overclock = "overclock",
  ShieldMatrix = "shield-matrix",
  HeavyPlasma = "heavy-plasma",
  SplitSpawn = "split-spawn",
  AcidSpit = "acid-spit",
  CreepTrails = "creep-trails",
  BroodSurge = "brood-surge",
  HiveMind = "hive-mind",
  Frenzy = "frenzy",
}

export interface Stats {
  readonly name: string;
  readonly style: Style;
  readonly role: Role;
  readonly health: number;
  readonly speed: number;
  readonly range: number;
  readonly damage: number;
  readonly cooldown: number;
  readonly radius: number;
  readonly hover: number;
  readonly shield: number;
  readonly attack: Attack;
  readonly projectileSpeed: number;
  readonly splash: number;
}

export const STATS: Readonly<Record<Kind, Stats>> = {
  [Kind.Skitter]: {
    name: "Skitter",
    style: Style.Goo,
    role: Role.Runner,
    health: 3.5,
    speed: 78,
    range: 16,
    damage: 1,
    cooldown: 0.5,
    radius: 9,
    hover: 0,
    shield: 0,
    attack: Attack.Bite,
    projectileSpeed: 0,
    splash: 0,
  },
  [Kind.Spitter]: {
    name: "Spitter",
    style: Style.Goo,
    role: Role.Shooter,
    health: 4.5,
    speed: 52,
    range: 170,
    damage: 1.6,
    cooldown: 1.5,
    radius: 10,
    hover: 0,
    shield: 0,
    attack: Attack.Glob,
    projectileSpeed: 260,
    splash: 0,
  },
  [Kind.Crusher]: {
    name: "Crusher",
    style: Style.Goo,
    role: Role.Tank,
    health: 12,
    speed: 40,
    range: 22,
    damage: 3,
    cooldown: 1.1,
    radius: 16,
    hover: 0,
    shield: 0,
    attack: Attack.Bite,
    projectileSpeed: 0,
    splash: 0,
  },
  [Kind.Gooling]: {
    name: "Gooling",
    style: Style.Goo,
    role: Role.Runner,
    health: 1,
    speed: 86,
    range: 12,
    damage: 0.5,
    cooldown: 0.5,
    radius: 5,
    hover: 0,
    shield: 0,
    attack: Attack.Bite,
    projectileSpeed: 0,
    splash: 0,
  },
  [Kind.Glider]: {
    name: "Glider",
    style: Style.Gears,
    role: Role.Runner,
    health: 5,
    speed: 92,
    range: 70,
    damage: 0.9,
    cooldown: 0.4,
    radius: 12,
    hover: 14,
    shield: 0,
    attack: Attack.Bolt,
    projectileSpeed: 650,
    splash: 0,
  },
  [Kind.Lancer]: {
    name: "Lancer",
    style: Style.Gears,
    role: Role.Shooter,
    health: 5,
    speed: 46,
    range: 230,
    damage: 2.4,
    cooldown: 1.7,
    radius: 11,
    hover: 26,
    shield: 0,
    attack: Attack.Beam,
    projectileSpeed: 0,
    splash: 0,
  },
  [Kind.Walker]: {
    name: "Walker",
    style: Style.Gears,
    role: Role.Tank,
    health: 18,
    speed: 30,
    range: 130,
    damage: 4,
    cooldown: 2.1,
    radius: 18,
    hover: 0,
    shield: 6,
    attack: Attack.Plasma,
    projectileSpeed: 340,
    splash: 34,
  },
};

export const KINDS: Readonly<Record<Style, Readonly<Record<Role, Kind>>>> = {
  [Style.Gears]: {
    [Role.Runner]: Kind.Glider,
    [Role.Shooter]: Kind.Lancer,
    [Role.Tank]: Kind.Walker,
  },
  [Style.Goo]: {
    [Role.Runner]: Kind.Skitter,
    [Role.Shooter]: Kind.Spitter,
    [Role.Tank]: Kind.Crusher,
  },
};

const BEATS: Readonly<Record<Role, Role>> = {
  [Role.Runner]: Role.Shooter,
  [Role.Shooter]: Role.Tank,
  [Role.Tank]: Role.Runner,
};

const COUNTER = { strong: 1.75, weak: 0.6, even: 1 } as const;

export function beats(role: Role): Role {
  return BEATS[role];
}

export function counteredBy(role: Role): Role {
  const roles = [Role.Runner, Role.Shooter, Role.Tank];
  return roles.find((other) => BEATS[other] === role) ?? Role.Runner;
}

export function counter(attacker: Role, defender: Role): number {
  if (BEATS[attacker] === defender) {
    return COUNTER.strong;
  }
  if (BEATS[defender] === attacker) {
    return COUNTER.weak;
  }
  return COUNTER.even;
}

export const ECONOMY = {
  startingOre: 150,
  specialize: 50,
  gooClaim: 30,
  gooDrain: 2,
  gooArmy: 0.85,
  upgradeStep: 60,
  maxLevel: 5,
  tower: 300,
  sizeBonus: 0.05,
  hqBounty: 200,
  levelSpeedup: 0.8,
} as const;

export const PRODUCTION_SECONDS: Readonly<Record<Style, number>> = {
  [Style.Gears]: 4.6,
  [Style.Goo]: 2.4,
};

export const TOWER = {
  health: 70,
  hqFactor: 2,
  range: 240,
  damage: 3,
  cooldown: 1.1,
  height: 84,
} as const;

export function specializeCost(style: Style, headquarters: boolean): number {
  return style === Style.Goo && !headquarters
    ? ECONOMY.gooClaim
    : ECONOMY.specialize;
}

export function upgradeCost(level: number): number {
  return ECONOMY.upgradeStep * level;
}

export interface Tier {
  readonly cost: number;
  readonly bases: number;
  readonly cards: readonly Card[];
}

export const RESEARCH: Readonly<Record<Style, readonly Tier[]>> = {
  [Style.Gears]: [
    { cost: 200, bases: 1, cards: [Card.PlatedHulls, Card.ServoLegs] },
    { cost: 450, bases: 2, cards: [Card.TurretGrid, Card.Overclock] },
    { cost: 900, bases: 4, cards: [Card.ShieldMatrix, Card.HeavyPlasma] },
  ],
  [Style.Goo]: [
    { cost: 100, bases: 1, cards: [Card.SplitSpawn, Card.AcidSpit] },
    { cost: 200, bases: 2, cards: [Card.CreepTrails, Card.BroodSurge] },
    { cost: 350, bases: 4, cards: [Card.HiveMind, Card.Frenzy] },
  ],
};

const SECOND_TREE_FACTOR = 1.5;

export interface CardInfo {
  readonly style: Style;
  readonly tier: number;
  readonly title: string;
  readonly text: string;
}

export const CARDS: Readonly<Record<Card, CardInfo>> = {
  [Card.PlatedHulls]: {
    style: Style.Gears,
    tier: 0,
    title: "Plated Hulls",
    text: "+30% health for Gears units",
  },
  [Card.ServoLegs]: {
    style: Style.Gears,
    tier: 0,
    title: "Servo Legs",
    text: "+25% speed for Gears units",
  },
  [Card.TurretGrid]: {
    style: Style.Gears,
    tier: 1,
    title: "Turret Grid",
    text: "Towers on Gears bases cost 40% less, hit more than twice as hard and take twice the damage",
  },
  [Card.Overclock]: {
    style: Style.Gears,
    tier: 1,
    title: "Overclock",
    text: "+50% production on Gears bases",
  },
  [Card.ShieldMatrix]: {
    style: Style.Gears,
    tier: 2,
    title: "Shield Matrix",
    text: "Every Gears unit carries a regrowing shield worth 60% of its health",
  },
  [Card.HeavyPlasma]: {
    style: Style.Gears,
    tier: 2,
    title: "Heavy Plasma",
    text: "Gears units deal 90% more damage",
  },
  [Card.SplitSpawn]: {
    style: Style.Goo,
    tier: 0,
    title: "Split Spawn",
    text: "Goo units pop into 2 goolings",
  },
  [Card.AcidSpit]: {
    style: Style.Goo,
    tier: 0,
    title: "Acid Spit",
    text: "Goo deals 40% more damage to Gears",
  },
  [Card.CreepTrails]: {
    style: Style.Goo,
    tier: 1,
    title: "Creep Trails",
    text: "Enemies near Goo bases move 35% slower",
  },
  [Card.BroodSurge]: {
    style: Style.Goo,
    tier: 1,
    title: "Brood Surge",
    text: "+40% production on Goo bases",
  },
  [Card.HiveMind]: {
    style: Style.Goo,
    tier: 2,
    title: "Hive Mind",
    text: "Goo units deal 4% more damage per Goo base",
  },
  [Card.Frenzy]: {
    style: Style.Goo,
    tier: 2,
    title: "Frenzy",
    text: "Goo attacks 40% faster near enemy bases",
  },
};

export const EFFECT = {
  platedHulls: 1.3,
  servoLegs: 1.25,
  turretDiscount: 0.6,
  turretDamage: 2.2,
  turretHealth: 2,
  overclock: 1.5,
  shieldShare: 0.6,
  heavyPlasma: 1.9,
  splitCount: 2,
  acidSpit: 1.4,
  creepSlow: 0.65,
  creepRange: 260,
  broodSurge: 1.4,
  hiveMind: 0.04,
  frenzy: 1.4,
  frenzyRange: 320,
} as const;

export function towerCost(
  cards: ReadonlySet<Card>,
  style: Style | null,
): number {
  if (cards.has(Card.TurretGrid) && style === Style.Gears) {
    return Math.round(ECONOMY.tower * EFFECT.turretDiscount);
  }
  return ECONOMY.tower;
}

export function researchCost(cards: ReadonlySet<Card>, card: Card): number {
  const info = CARDS[card];
  const tier = RESEARCH[info.style][info.tier];
  if (tier === undefined) {
    return Number.POSITIVE_INFINITY;
  }
  const started = [...cards].some((owned) => CARDS[owned].style !== info.style);
  return started ? Math.round(tier.cost * SECOND_TREE_FACTOR) : tier.cost;
}

export function tierDone(
  cards: ReadonlySet<Card>,
  style: Style,
  tier: number,
): boolean {
  return RESEARCH[style][tier]?.cards.some((card) => cards.has(card)) === true;
}

export function researchable(
  cards: ReadonlySet<Card>,
  card: Card,
  styled: number,
): boolean {
  const info = CARDS[card];
  const tier = RESEARCH[info.style][info.tier];
  if (tier === undefined || tierDone(cards, info.style, info.tier)) {
    return false;
  }
  const previous =
    info.tier === 0 || tierDone(cards, info.style, info.tier - 1);
  return previous && styled >= tier.bases;
}

export function income(incomes: readonly number[]): number {
  const raw = incomes.reduce((sum, value) => sum + value, 0);
  return raw * (1 + ECONOMY.sizeBonus * Math.max(0, incomes.length - 1));
}
