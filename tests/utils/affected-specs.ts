import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";

const SPECS = "tests/specs/**/*.spec.ts";

const GAME_FOLDERS = [
  /^src\/games\/(?<game>[^/]+)\//u,
  /^tests\/specs\/games\/(?<game>[^/]+)\//u,
] as const;

function gameOf(file: string): string | null {
  for (const folder of GAME_FOLDERS) {
    const game = folder.exec(file)?.groups?.["game"];
    if (game !== undefined) {
      return game;
    }
  }
  return null;
}

function git(directory: string, args: readonly string[]): string[] {
  return execFileSync("git", args, {
    cwd: directory,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })
    .split("\n")
    .filter((line) => line !== "");
}

function filesChangedSince(directory: string, base: string): string[] | null {
  try {
    const [mergeBase] = git(directory, ["merge-base", base, "HEAD"]);
    if (mergeBase === undefined) {
      return null;
    }
    return [
      ...git(directory, ["diff", "--name-only", "--no-renames", mergeBase]),
      ...git(directory, ["ls-files", "--others", "--exclude-standard"]),
    ];
  } catch {
    return null;
  }
}

export function affectedSpecs(directory: string, base: string): string[] {
  const specs = globSync(SPECS, { cwd: directory }).sort();
  const changedFiles = filesChangedSince(directory, base);
  if (changedFiles === null) {
    return specs;
  }

  const changedGames = changedFiles.map(gameOf);
  if (changedGames.includes(null)) {
    return specs;
  }

  return specs.filter((spec) => {
    const game = gameOf(spec);
    return game === null || changedGames.includes(game);
  });
}
