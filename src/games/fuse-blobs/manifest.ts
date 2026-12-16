import * as Game from "#/src/kit/game.ts";

export const manifest: Game.Manifest = {
  id: "fuse-blobs",
  name: "Fuse Blobs",
  description:
    "Drop bombs in a maze, break crates and be the last blob wobbling. Bots fill empty seats.",
  minPlayers: 1,
  maxPlayers: Game.MAX_PLAYERS,
  load: () => import("#/src/games/fuse-blobs/view/app.ts"),
};
