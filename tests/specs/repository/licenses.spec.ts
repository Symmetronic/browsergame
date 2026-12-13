import packageJson from "#/package.json" with { type: "json" };
import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import { PROJECT_DIRECTORY } from "#/tests/utils/project-directory.ts";
import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const license = readFileSync(join(PROJECT_DIRECTORY, "LICENSE"), {
  encoding: "utf8",
});

const COPYRIGHT = /^Copyright \(c\) \d{4} (?<holder>.+)$/mu;

const AUTHOR_NAME = /^(?<name>[^<(]+?)\s*(?:[<(]|$)/u;

const DEPENDENCY = { name: "dependency", version: "1.0.0" } as const;

function runLicenseCheckWithDependency(
  dependencyLicense: string | undefined,
): SpawnSyncReturns<string> {
  using project = createFixtureProject({
    filesToWrite: {
      "package.json": JSON.stringify({
        name: "fixture",
        version: "1.0.0",
        private: true,
        dependencies: { [DEPENDENCY.name]: DEPENDENCY.version },
      }),
      [`node_modules/${DEPENDENCY.name}/package.json`]: JSON.stringify({
        ...DEPENDENCY,
        license: dependencyLicense,
      }),
    },
  });

  return spawnSync(
    "npm",
    ["run", "license:check", "--", "--start", project.directory],
    { encoding: "utf8" },
  );
}

describe("licenses", () => {
  describe("project license", () => {
    it("LICENSE matches the license in package.json", () => {
      const [title] = license.split("\n");

      assert.equal(title, `${packageJson.license} License`);
    });

    it("LICENSE names the author from package.json as copyright holder", () => {
      const copyrightHolder = COPYRIGHT.exec(license)?.groups?.["holder"];
      const authorName = AUTHOR_NAME.exec(packageJson.author)?.groups?.["name"];

      assert.equal(copyrightHolder, authorName);
    });
  });

  describe("dependency licenses", () => {
    it("license:check accepts dependencies with a permissive license", () => {
      const result = runLicenseCheckWithDependency("MIT");

      assert.equal(result.status, 0, result.stderr);
    });

    it("license:check rejects dependencies with a copyleft license", () => {
      const result = runLicenseCheckWithDependency("GPL-3.0");

      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /"GPL-3\.0" which is not permitted/u);
    });

    it("license:check rejects dependencies without a license", () => {
      const result = runLicenseCheckWithDependency(undefined);

      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /"UNKNOWN" which is not permitted/u);
    });
  });
});
