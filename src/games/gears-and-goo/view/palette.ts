import { NEUTRAL } from "#/src/games/gears-and-goo/game/world.ts";

export interface Tint {
  readonly main: string;
  readonly dark: string;
  readonly deep: string;
  readonly light: string;
  readonly glow: string;
  readonly name: string;
}

const COLORS = [
  { hex: "#4fa8ff", name: "Blue" },
  { hex: "#ff8f3f", name: "Orange" },
  { hex: "#6fd36b", name: "Green" },
  { hex: "#ff6fb0", name: "Pink" },
  { hex: "#f2d14b", name: "Yellow" },
  { hex: "#b98cff", name: "Violet" },
  { hex: "#4fd6c8", name: "Cyan" },
  { hex: "#ff5a5a", name: "Red" },
] as const;

const NEUTRAL_COLOR = { hex: "#a39a88", name: "Neutral" } as const;

const SHADE = { dark: 0.62, deep: 0.36, light: 0.55, glow: 0.4 } as const;
const HEX = { red: 1, green: 3, blue: 5, width: 2, base: 16 } as const;

export const HULL = {
  bright: "#dde6ee",
  mid: "#9fb0c0",
  dark: "#3a4654",
  deep: "#1d2630",
} as const;

function channels(hex: string): readonly [number, number, number] {
  const read = (start: number): number =>
    Number.parseInt(hex.slice(start, start + HEX.width), HEX.base);
  return [read(HEX.red), read(HEX.green), read(HEX.blue)];
}

function rgb(red: number, green: number, blue: number): string {
  return `rgb(${String(Math.round(red))},${String(Math.round(green))},${String(Math.round(blue))})`;
}

const MAX = 255;

function scaled(hex: string, factor: number): string {
  const [red, green, blue] = channels(hex);
  return rgb(red * factor, green * factor, blue * factor);
}

function lifted(hex: string, amount: number): string {
  const [red, green, blue] = channels(hex);
  return rgb(
    red + (MAX - red) * amount,
    green + (MAX - green) * amount,
    blue + (MAX - blue) * amount,
  );
}

function build(color: { readonly hex: string; readonly name: string }): Tint {
  return {
    main: color.hex,
    dark: scaled(color.hex, SHADE.dark),
    deep: scaled(color.hex, SHADE.deep),
    light: lifted(color.hex, SHADE.light),
    glow: lifted(color.hex, SHADE.glow),
    name: color.name,
  };
}

const TINTS = COLORS.map(build);
const NEUTRAL_TINT = build(NEUTRAL_COLOR);

export function tint(owner: number): Tint {
  if (owner === NEUTRAL) {
    return NEUTRAL_TINT;
  }
  return TINTS[owner % TINTS.length] ?? NEUTRAL_TINT;
}

export function alpha(hex: string, amount: number): string {
  const [red, green, blue] = channels(hex);
  return `rgba(${String(red)},${String(green)},${String(blue)},${String(amount)})`;
}
