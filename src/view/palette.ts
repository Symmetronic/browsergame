export const PLAYER_COLORS: readonly string[] = [
  "#ff7a8a",
  "#5cc8ff",
  "#ffd25c",
  "#7ee0a1",
  "#b892ff",
  "#ff9f5c",
  "#ff8fd1",
  "#4fd6c8",
];

const PLAYER_SHADES: readonly string[] = [
  "#d95a6c",
  "#3aa5db",
  "#e0b23c",
  "#58c080",
  "#9670dd",
  "#e07f3c",
  "#dd6db0",
  "#2fb4a6",
];

export const INK = "#3d3553";

export const PAPER = "#fffaf3";

export const BACKGROUND = "#f3e9dc";

export const FLOOR_LIGHT = "#f7eee2";

export const FLOOR_DARK = "#f1e4d2";

export const WALL_TOP = "#b9aacc";

export const WALL_LIP = "#9c8db1";

export const BORDER_TOP = "#a99bbd";

export const BORDER_LIP = "#8b7da0";

export const CRATE_TOP = "#f6c68e";

export const CRATE_LIP = "#e9a866";

export const CRATE_LINE = "rgba(160, 100, 40, 0.35)";

export const ICE = "#d6efff";

export const ICE_SHINE = "rgba(255, 255, 255, 0.7)";

export const PORTAL_COLORS: readonly string[] = ["#b892ff", "#4fd6c8"];

export const FLAME_OUTER = "#ff8a5c";

export const FLAME_MIDDLE = "#ffd36b";

export const FLAME_CORE = "#fff6dc";

export const DANGER = "rgba(255, 90, 110, 0.35)";

export const SHADOW = "rgba(61, 53, 83, 0.14)";

export const HIGHLIGHT = "rgba(255, 255, 255, 0.45)";

export const BLUSH = "rgba(255, 120, 140, 0.35)";

export const POWER_UP_COLORS = {
  bomb: INK,
  range: "#ff8a5c",
  speed: "#5cc8ff",
} as const;

export function playerColor(color: number): string {
  return PLAYER_COLORS[color] ?? INK;
}

export function playerShade(color: number): string {
  return PLAYER_SHADES[color] ?? INK;
}
