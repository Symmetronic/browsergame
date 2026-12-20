import * as CatPier from "#/src/games/cat-pier/manifest.ts";
import * as FuseBlobs from "#/src/games/fuse-blobs/manifest.ts";
import type * as Game from "#/src/kit/game.ts";

export const GAMES: readonly Game.Manifest[] = [
  FuseBlobs.manifest,
  CatPier.manifest,
];
