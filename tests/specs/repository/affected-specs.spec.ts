import { affectedSpecs } from "#/tests/utils/affected-specs.ts";
import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const PLATFORM_SPEC = "tests/specs/platform/lobby.spec.ts";
const ALPHA_SPEC = "tests/specs/games/alpha/rules.spec.ts";
const BETA_SPEC = "tests/specs/games/beta/rules.spec.ts";
const ALL_SPECS = [ALPHA_SPEC, BETA_SPEC, PLATFORM_SPEC];

const COMMITTED_FILES = {
  [PLATFORM_SPEC]: "",
  [ALPHA_SPEC]: "",
  [BETA_SPEC]: "",
  "src/games/alpha/rules.ts": "",
  "src/games/beta/rules.ts": "",
  "src/kit/game.ts": "",
  "README.md": "",
};

interface Checkout {
  readonly directory: string;
  readonly git: (...args: readonly string[]) => void;
}

type Change = (checkout: Checkout) => void;

function specsAffectedBy(change: Change, base = "HEAD"): string[] {
  using project = createFixtureProject({ filesToWrite: COMMITTED_FILES });
  const git = (...args: readonly string[]): void => {
    project.run("git", [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ]);
  };
  git("init", "--quiet");
  git("add", ".");
  git("commit", "--quiet", "--message", "Initial");
  change({ directory: project.directory, git });
  return affectedSpecs(project.directory, base);
}

function edit(file: string): Change {
  return ({ directory }) => {
    writeFileSync(join(directory, file), "changed\n");
  };
}

describe("affected specs", () => {
  it("runs only the specs outside the games when nothing changed", () => {
    assert.deepEqual(
      specsAffectedBy(() => undefined),
      [PLATFORM_SPEC],
    );
  });

  it("runs a game's specs when its source folder changed", () => {
    assert.deepEqual(specsAffectedBy(edit("src/games/alpha/rules.ts")), [
      ALPHA_SPEC,
      PLATFORM_SPEC,
    ]);
  });

  it("runs a game's specs when its test folder changed", () => {
    assert.deepEqual(specsAffectedBy(edit(BETA_SPEC)), [
      BETA_SPEC,
      PLATFORM_SPEC,
    ]);
  });

  it("runs a game's specs when a new untracked file appears in its folder", () => {
    assert.deepEqual(specsAffectedBy(edit("src/games/beta/new.ts")), [
      BETA_SPEC,
      PLATFORM_SPEC,
    ]);
  });

  it("runs a game's specs when a file in its folder was deleted", () => {
    assert.deepEqual(
      specsAffectedBy(({ directory }) => {
        rmSync(join(directory, "src/games/alpha/rules.ts"));
      }),
      [ALPHA_SPEC, PLATFORM_SPEC],
    );
  });

  it("runs every game's specs when a file outside the game folders changed", () => {
    assert.deepEqual(specsAffectedBy(edit("src/kit/game.ts")), ALL_SPECS);
    assert.deepEqual(specsAffectedBy(edit("README.md")), ALL_SPECS);
  });

  it("compares against the merge base of the given base ref", () => {
    assert.deepEqual(
      specsAffectedBy((checkout) => {
        edit("src/games/beta/rules.ts")(checkout);
        checkout.git("commit", "--quiet", "--all", "--message", "Beta");
      }, "HEAD^"),
      [BETA_SPEC, PLATFORM_SPEC],
    );
  });

  it("runs every spec when the base ref cannot be resolved", () => {
    assert.deepEqual(
      specsAffectedBy(() => undefined, "missing-ref"),
      ALL_SPECS,
    );
  });
});
