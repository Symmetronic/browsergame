import type * as Game from "#/src/kit/game.ts";

export const manifest: Game.Manifest = {
  id: "gears-and-goo",
  name: "Gears & Goo",
  description:
    "Tiny tower wars on a desert planet: capture bases, pick Gears or Goo, counter your rivals.",
  minPlayers: 1,
  maxPlayers: 8,
  load: () => import("#/src/games/gears-and-goo/view/app.ts"),
};
