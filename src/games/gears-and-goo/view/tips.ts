export enum Tip {
  Hq = "hq",
  Style = "style",
  Free = "free",
  Wave = "wave",
  Lanes = "lanes",
  Spend = "spend",
  Captured = "captured",
  Siege = "siege",
  Research = "research",
}

export interface Situation {
  readonly seconds: number;
  readonly hqSelected: boolean;
  readonly selectedUnstyled: boolean;
  readonly styled: number;
  readonly wave: number;
  readonly waveIn: number;
  readonly lanes: number;
  readonly ore: number;
  readonly capturedUnstyled: boolean;
  readonly underAttack: boolean;
  readonly researchOpen: boolean;
}

export const TIP_TEXT: Readonly<Record<Tip, string>> = {
  [Tip.Hq]:
    "This is your HQ, under the YOU arrow. Tap it to manage it. ⌂ jumps back here, ⤢ shows the whole map.",
  [Tip.Style]:
    "Pick Gears or Goo. Goo swarms fast and grabs bases quickly; Gears is slow and pricey but wins the long game.",
  [Tip.Free]:
    "Your base now builds units on its own, for free. Pick what it builds: Runner beats Shooter, Shooter beats Tank, Tank beats Runner.",
  [Tip.Wave]:
    "Every 30 s all your bases send their units together. The bar at the top fills and the music builds up to each wave.",
  [Tip.Lanes]:
    "Pick where units march: select a base and tap an arrow on a lane. Units that reach one of your bases follow that base's lane. Auto picks the nearest base you don't own.",
  [Tip.Spend]:
    "Ore pays for upgrades, not units. More production means bigger waves, a tower holds a base on its own.",
  [Tip.Captured]:
    "You took a base! It produces nothing until you pick a style for it. Goo is cheaper to set up on captured bases.",
  [Tip.Siege]:
    "A base is under attack: enemies standing on it drain its ring. Defenders or a tower stop that.",
  [Tip.Research]:
    "Research makes your units stronger. Goo research is cheap and early, Gears research is expensive and strong late.",
};

const SPEND_ORE = 120;
const RESEARCH_ORE = 100;
const RESEARCH_SECONDS = 75;
const WAVE_WARNING = 15;

const ORDER: readonly Tip[] = [
  Tip.Siege,
  Tip.Captured,
  Tip.Hq,
  Tip.Style,
  Tip.Free,
  Tip.Wave,
  Tip.Lanes,
  Tip.Spend,
  Tip.Research,
];

function ready(tip: Tip, now: Situation): boolean {
  switch (tip) {
    case Tip.Hq: {
      return now.styled === 0 && !now.hqSelected;
    }
    case Tip.Style: {
      return now.selectedUnstyled;
    }
    case Tip.Free: {
      return now.styled > 0;
    }
    case Tip.Wave: {
      return now.styled > 0 && now.wave === 0 && now.waveIn <= WAVE_WARNING;
    }
    case Tip.Lanes: {
      return now.wave > 0 && now.lanes === 0;
    }
    case Tip.Spend: {
      return now.styled > 0 && now.ore >= SPEND_ORE;
    }
    case Tip.Captured: {
      return now.capturedUnstyled;
    }
    case Tip.Siege: {
      return now.underAttack;
    }
    case Tip.Research: {
      return (
        now.styled > 0 &&
        now.ore >= RESEARCH_ORE &&
        now.seconds >= RESEARCH_SECONDS &&
        !now.researchOpen
      );
    }
  }
}

export function followed(tip: Tip, now: Situation): boolean {
  switch (tip) {
    case Tip.Hq: {
      return now.hqSelected || now.styled > 0;
    }
    case Tip.Style: {
      return now.styled > 0 && !now.selectedUnstyled;
    }
    case Tip.Lanes: {
      return now.lanes > 0;
    }
    case Tip.Research: {
      return now.researchOpen;
    }
    case Tip.Captured: {
      return !now.capturedUnstyled;
    }
    case Tip.Free:
    case Tip.Wave:
    case Tip.Spend:
    case Tip.Siege: {
      return false;
    }
  }
}

export function next(now: Situation, seen: ReadonlySet<Tip>): Tip | null {
  return ORDER.find((tip) => !seen.has(tip) && ready(tip, now)) ?? null;
}
