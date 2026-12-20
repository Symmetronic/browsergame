export enum Cue {
  Start = "start",
  GoodCast = "good-cast",
  Hooked = "hooked",
  CatchSmall = "catch-small",
  CatchMid = "catch-mid",
  CatchBig = "catch-big",
  Fizzle = "fizzle",
  Early = "early",
  Stolen = "stolen",
  OffStrike = "off-strike",
  Snap = "snap",
  Lost = "lost",
  Escape = "escape",
  Shore = "shore",
  Short = "short",
  NoBite = "no-bite",
  Idle = "idle",
  Snowed = "snowed",
  Lead = "lead",
  Behind = "behind",
  Won = "won",
  Tie = "tie",
  Shopping = "shopping",
}

export enum FishCue {
  Bait = "bait",
  Hooked = "hooked",
  Escape = "escape",
}

export const GULL_LINES: Readonly<Record<Cue, readonly string[]>> = {
  [Cue.Start]: [
    "The pier awaits, my liege.",
    "Your Majesty's fish await. Allegedly.",
  ],
  [Cue.GoodCast]: ["A cast fit for a king!", "Exquisite form, my lords."],
  [Cue.Hooked]: ["The hook is set, sire!", "We have it, my liege!"],
  [Cue.CatchSmall]: [
    "A minnow, sire. Modest. Magnificent.",
    "Small, my liege, yet noble.",
  ],
  [Cue.CatchMid]: [
    "My liege, a perch of rare distinction!",
    "Fetch the royal bucket!",
    "The pier rejoices, sire!",
  ],
  [Cue.CatchBig]: [
    "Golden carp! The realm is saved!",
    "History will remember this fish, sire!",
  ],
  [Cue.Fizzle]: [
    "Bold. Wrong, but bold.",
    "Together. It's one word.",
    "Solo careers rarely work.",
  ],
  [Cue.Early]: ["Patience. Ever heard of it?", "And... it's gone. Nice."],
  [Cue.Stolen]: ["Free snack. Thanks.", "The fish says thanks."],
  [Cue.OffStrike]: ["One paw. Adorable.", "Sync? Never heard of her."],
  [Cue.Snap]: ["Snap. Classic.", "That line had dreams."],
  [Cue.Lost]: ["Eyes on the fish, genius.", "Admiring the clouds?"],
  [Cue.Escape]: ["Bye, dinner.", "Gone. Like your dignity."],
  [Cue.Shore]: ["That's a bush.", "The reeds say hi."],
  [Cue.Short]: ["Mighty. For a sneeze.", "Swipe like you mean it."],
  [Cue.NoBite]: ["Empty water. Bold choice.", "Nobody home. Aim at fish."],
  [Cue.Idle]: ["Any time now.", "The fish are napping. Like you."],
  [Cue.Snowed]: ["Snow in your eyes. Festive.", "Can't see? Merry Christmas."],
  [Cue.Lead]: ["We lead, my liege! Glorious!", "The rivals tremble, sire!"],
  [Cue.Behind]: ["The rivals are winning. Cute.", "Behind. Again. Charming."],
  [Cue.Won]: [
    "Victory, my liege! Songs will be sung!",
    "The realm bows to your bucket, sire!",
  ],
  [Cue.Tie]: ["A tie. How diplomatic.", "Equal. Equally mediocre."],
  [Cue.Shopping]: [
    "Spend wisely, my liege.",
    "The finest wares, sire. Mostly.",
  ],
};

export const FISH_LINES: Readonly<Record<FishCue, readonly string[]>> = {
  [FishCue.Bait]: ["Ooh, snack?", "Free worm? Don't mind if I do."],
  [FishCue.Hooked]: ["Unhand me, furball!", "I want a lawyer!"],
  [FishCue.Escape]: ["Ha! Later, kitties!", "Blub you!"],
};

export function pickLine(
  pool: readonly string[],
  random: () => number,
  last: string | undefined,
): string {
  const fresh = pool.length > 1 ? pool.filter((line) => line !== last) : pool;
  return fresh[Math.floor(random() * fresh.length)] ?? pool[0] ?? "";
}
