import type * as Game from "#/src/kit/game.ts";

export const manifest: Game.Manifest = {
  id: "cat-pier",
  name: "Cat Pier",
  description:
    "Plush cats fish from two piers on one lake. Eyes aim with the gyro, two paws cast and reel in sync. Biggest catch wins.",
  minPlayers: 1,
  maxPlayers: 6,
  load: () => import("#/src/games/cat-pier/view/app.ts"),
};
