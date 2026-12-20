export enum Item {
  Lure = "lure",
  LuckyBait = "lucky-bait",
  StrongLine = "strong-line",
  LongRod = "long-rod",
  FairyLights = "fairy-lights",
  Snowball = "snowball",
  SantaHat = "santa-hat",
}

export enum Shelf {
  Gear = "gear",
  Christmas = "christmas",
}

export interface Offer {
  readonly item: Item;
  readonly shelf: Shelf;
  readonly name: string;
  readonly icon: string;
  readonly price: number;
  readonly text: string;
  readonly once: boolean;
}

export const OFFERS: readonly Offer[] = [
  {
    item: Item.Lure,
    shelf: Shelf.Gear,
    name: "Wiggle lure",
    icon: "🪱",
    price: 5,
    text: "Fish find your bobber from farther away and bite sooner.",
    once: true,
  },
  {
    item: Item.LuckyBait,
    shelf: Shelf.Gear,
    name: "Lucky bait",
    icon: "🍀",
    price: 8,
    text: "Rare fish prefer your bobber.",
    once: true,
  },
  {
    item: Item.StrongLine,
    shelf: Shelf.Gear,
    name: "Strong line",
    icon: "🧵",
    price: 6,
    text: "Missed notes strain the line much less.",
    once: true,
  },
  {
    item: Item.LongRod,
    shelf: Shelf.Gear,
    name: "Long rod",
    icon: "🎣",
    price: 4,
    text: "Cast farther with less effort.",
    once: true,
  },
  {
    item: Item.FairyLights,
    shelf: Shelf.Christmas,
    name: "Fairy lights",
    icon: "✨",
    price: 9,
    text: "Twinkly lights on your pier draw fish closer.",
    once: true,
  },
  {
    item: Item.Snowball,
    shelf: Shelf.Christmas,
    name: "Snowball",
    icon: "❄️",
    price: 4,
    text: "Next round, snow covers the rival Eyes' view for a few seconds.",
    once: false,
  },
  {
    item: Item.SantaHat,
    shelf: Shelf.Christmas,
    name: "Santa hat",
    icon: "🎅",
    price: 2,
    text: "Your cat looks festive. Purely for style.",
    once: true,
  },
];

export function offer(item: Item): Offer {
  const found = OFFERS.find((o) => o.item === item);
  if (found === undefined) {
    throw new Error(`Unknown item ${item}`);
  }
  return found;
}

export interface Purse {
  readonly yarn: number;
  readonly owned: readonly Item[];
}

export function canBuy(purse: Purse, item: Item): boolean {
  const o = offer(item);
  return purse.yarn >= o.price && !(o.once && purse.owned.includes(item));
}

export function buy(purse: Purse, item: Item): Purse {
  if (!canBuy(purse, item)) {
    return purse;
  }
  return {
    yarn: purse.yarn - offer(item).price,
    owned: [...purse.owned, item],
  };
}

export function isItem(value: unknown): value is Item {
  return OFFERS.some((o) => o.item === value);
}
