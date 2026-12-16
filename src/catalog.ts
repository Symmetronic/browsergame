import * as FuseBlobs from "#/src/games/fuse-blobs/manifest.ts";
import * as GearsAndGoo from "#/src/games/gears-and-goo/manifest.ts";
import type * as Game from "#/src/kit/game.ts";

export const GAMES: readonly Game.Manifest[] = [
  FuseBlobs.manifest,
  GearsAndGoo.manifest,
];
