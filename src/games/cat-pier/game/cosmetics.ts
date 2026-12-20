export enum Slot {
  Hat = "hat",
  Neck = "neck",
  Fur = "fur",
}

export enum Cosmetic {
  Beanie = "beanie",
  FlowerCrown = "flower-crown",
  Crown = "crown",
  Scarf = "scarf",
  BowTie = "bow-tie",
  Bell = "bell",
  Snow = "snow",
  Midnight = "midnight",
  Calico = "calico",
}

export interface Wear {
  readonly id: Cosmetic;
  readonly slot: Slot;
  readonly name: string;
  readonly icon: string;
  readonly price: number;
}

export const WARDROBE: readonly Wear[] = [
  {
    id: Cosmetic.Beanie,
    slot: Slot.Hat,
    name: "Cosy beanie",
    icon: "🧢",
    price: 12,
  },
  {
    id: Cosmetic.FlowerCrown,
    slot: Slot.Hat,
    name: "Flower crown",
    icon: "🌸",
    price: 20,
  },
  {
    id: Cosmetic.Crown,
    slot: Slot.Hat,
    name: "Royal crown",
    icon: "👑",
    price: 40,
  },
  {
    id: Cosmetic.Scarf,
    slot: Slot.Neck,
    name: "Red scarf",
    icon: "🧣",
    price: 10,
  },
  {
    id: Cosmetic.BowTie,
    slot: Slot.Neck,
    name: "Bow tie",
    icon: "🎀",
    price: 15,
  },
  {
    id: Cosmetic.Bell,
    slot: Slot.Neck,
    name: "Bell collar",
    icon: "🔔",
    price: 18,
  },
  {
    id: Cosmetic.Snow,
    slot: Slot.Fur,
    name: "Snow-white fur",
    icon: "🤍",
    price: 25,
  },
  {
    id: Cosmetic.Midnight,
    slot: Slot.Fur,
    name: "Midnight fur",
    icon: "🖤",
    price: 25,
  },
  {
    id: Cosmetic.Calico,
    slot: Slot.Fur,
    name: "Calico fur",
    icon: "🧡",
    price: 35,
  },
];

export type Outfit = Readonly<Record<Slot, Cosmetic | null>>;

export interface Wardrobe {
  readonly wallet: number;
  readonly owned: readonly Cosmetic[];
  readonly outfit: Outfit;
}

export const BARE: Outfit = {
  [Slot.Hat]: null,
  [Slot.Neck]: null,
  [Slot.Fur]: null,
};

export const EMPTY_WARDROBE: Wardrobe = { wallet: 0, owned: [], outfit: BARE };

export const SLOTS: readonly Slot[] = [Slot.Hat, Slot.Neck, Slot.Fur];

export function wear(id: Cosmetic): Wear {
  const found = WARDROBE.find((w) => w.id === id);
  if (found === undefined) {
    throw new Error(`Unknown cosmetic ${id}`);
  }
  return found;
}

export function isCosmetic(value: unknown): value is Cosmetic {
  return WARDROBE.some((w) => w.id === value);
}

export function credit(wardrobe: Wardrobe, amount: number): Wardrobe {
  return {
    ...wardrobe,
    wallet: wardrobe.wallet + Math.max(0, Math.round(amount)),
  };
}

export function purchase(wardrobe: Wardrobe, id: Cosmetic): Wardrobe {
  const item = wear(id);
  if (wardrobe.owned.includes(id) || wardrobe.wallet < item.price) {
    return wardrobe;
  }
  return {
    wallet: wardrobe.wallet - item.price,
    owned: [...wardrobe.owned, id],
    outfit: { ...wardrobe.outfit, [item.slot]: id },
  };
}

export function toggle(wardrobe: Wardrobe, id: Cosmetic): Wardrobe {
  if (!wardrobe.owned.includes(id)) {
    return wardrobe;
  }
  const slot = wear(id).slot;
  return {
    ...wardrobe,
    outfit: {
      ...wardrobe.outfit,
      [slot]: wardrobe.outfit[slot] === id ? null : id,
    },
  };
}

export function merge(outfits: readonly Outfit[]): Outfit {
  const pick = (slot: Slot): Cosmetic | null =>
    outfits.find((o) => o[slot] !== null)?.[slot] ?? null;
  return {
    [Slot.Hat]: pick(Slot.Hat),
    [Slot.Neck]: pick(Slot.Neck),
    [Slot.Fur]: pick(Slot.Fur),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function readOutfit(value: unknown): Outfit {
  if (!isRecord(value)) {
    return BARE;
  }
  const slotValue = (slot: Slot): Cosmetic | null => {
    const v = value[slot];
    return isCosmetic(v) && wear(v).slot === slot ? v : null;
  };
  return {
    [Slot.Hat]: slotValue(Slot.Hat),
    [Slot.Neck]: slotValue(Slot.Neck),
    [Slot.Fur]: slotValue(Slot.Fur),
  };
}

export function readWardrobe(value: unknown): Wardrobe {
  if (!isRecord(value)) {
    return EMPTY_WARDROBE;
  }
  const wallet =
    typeof value["wallet"] === "number" && Number.isFinite(value["wallet"])
      ? Math.max(0, Math.floor(value["wallet"]))
      : 0;
  const rawOwned = value["owned"];
  const owned = Array.isArray(rawOwned)
    ? WARDROBE.map((w) => w.id).filter((id) => rawOwned.includes(id))
    : [];
  const outfit = readOutfit(value["outfit"]);
  const equipped = (slot: Slot): Cosmetic | null => {
    const id = outfit[slot];
    return id !== null && owned.includes(id) ? id : null;
  };
  return {
    wallet,
    owned,
    outfit: {
      [Slot.Hat]: equipped(Slot.Hat),
      [Slot.Neck]: equipped(Slot.Neck),
      [Slot.Fur]: equipped(Slot.Fur),
    },
  };
}
