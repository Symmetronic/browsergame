import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import { PROJECT_DIRECTORY } from "#/tests/utils/project-directory.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, it } from "node:test";

const UNFORMATTED_SOURCE = `import { b } from "./b.ts";
import { a } from "./a.ts";
export const pair = {a,b}
`;

const FORMATTED_SOURCE = `import { a } from "./a.ts";
import { b } from "./b.ts";
export const pair = { a, b };
`;

function runCommitMessageHook(message: string): number | null {
  using project = createFixtureProject({
    filesToWrite: { COMMIT_EDITMSG: message },
  });

  return spawnSync(
    "git",
    [
      "hook",
      "run",
      "commit-msg",
      "--",
      join(project.directory, "COMMIT_EDITMSG"),
    ],
    { cwd: PROJECT_DIRECTORY, encoding: "utf8" },
  ).status;
}

describe("commits", () => {
  it("commit-msg hook accepts Conventional Commits with a capitalized summary", () => {
    assert.equal(runCommitMessageHook("feat: Add login"), 0);
  });

  it("commit-msg hook rejects messages without a Conventional Commits type", () => {
    assert.notEqual(runCommitMessageHook("Add login"), 0);
  });

  it("commit-msg hook rejects summaries that are not capitalized", () => {
    assert.notEqual(runCommitMessageHook("feat: add login"), 0);
  });

  it("lint-staged formats staged files and organizes their imports", () => {
    using project = createFixtureProject({
      filesCopiedFromRepository: [
        ".lintstagedrc.json",
        "package.json",
        "prettier.config.ts",
      ],
      linkNodeModules: true,
      filesToWrite: { "fixture.ts": UNFORMATTED_SOURCE },
    });
    project.run("git", ["init", "--quiet"]);
    project.run("git", ["add", "fixture.ts"]);

    const result = project.run("lint-staged", []);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      project.run("git", ["show", ":fixture.ts"]).stdout,
      FORMATTED_SOURCE,
    );
  });
});
