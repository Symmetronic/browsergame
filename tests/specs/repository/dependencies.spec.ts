import packageJson from "#/package.json" with { type: "json" };
import {
  assertIsNumber,
  assertIsObject,
  assertIsString,
} from "#/tests/utils/assert.ts";
import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const DEPENDENCY_PROPERTIES = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

const VERSION = String.raw`\d+\.\d+\.\d+(?:-[\da-z-]+(?:\.[\da-z-]+)*)?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?`;

const EXACT_VERSION = new RegExp(`^${VERSION}$`, "iu");

const EXACT_OR_CARET_VERSION = new RegExp(`^\\^?${VERSION}$`, "iu");

const MINIMUM_RELEASE_AGE_IN_DAYS = 7;

const packageJsonProperties: Readonly<Record<string, unknown>> = packageJson;

const INSTALL_SCRIPT_MARKER = "install-script-ran";

const INSTALL_SCRIPT = `node -e "require('fs').writeFileSync(process.env.INIT_CWD + '/${INSTALL_SCRIPT_MARKER}', '')"`;

const NPM_INSTALL_ARGS = ["install", "--no-audit", "--no-fund"] as const;

function createProjectWithDependency(
  specifier: string,
  filesToWrite: Readonly<Record<string, string>> = {},
): ReturnType<typeof createFixtureProject> {
  return createFixtureProject({
    filesCopiedFromRepository: [".npmrc"],
    filesToWrite: {
      "package.json": JSON.stringify({
        dependencies: { dependency: specifier },
      }),
      ...filesToWrite,
    },
  });
}

function installDependency(specifier: string): SpawnSyncReturns<string> {
  using project = createProjectWithDependency(specifier);

  return project.run("npm", NPM_INSTALL_ARGS);
}

describe("dependencies", () => {
  it("package.json pins direct dependencies to exact versions, so that upgrades are deliberate", () => {
    for (const property of DEPENDENCY_PROPERTIES) {
      const dependencies = packageJsonProperties[property] ?? {};
      assertIsObject(dependencies, `${property} must be an object`);

      for (const [name, version] of Object.entries(dependencies)) {
        assertIsString(version, `${property}.${name} must be a version string`);
        assert.match(
          version,
          EXACT_VERSION,
          `${property}.${name} must use an exact version, got "${version}"`,
        );
      }
    }
  });

  it("package.json overrides set exact or caret versions, so that they act as a safety floor for transitive dependencies while the lockfile pins the resolved version", () => {
    const assertOverrides = (overrides: unknown, path: string): void => {
      assertIsObject(overrides, `${path} must be an object`);

      for (const [name, value] of Object.entries(overrides)) {
        const entryPath = `${path}.${name}`;

        if (typeof value === "object") {
          assertOverrides(value, entryPath);
          continue;
        }

        assertIsString(value, `${entryPath} must be a version string`);
        assert.match(
          value,
          EXACT_OR_CARET_VERSION,
          `${entryPath} must use an exact or caret version, got "${value}"`,
        );
      }
    };

    assertOverrides(packageJsonProperties["overrides"] ?? {}, "overrides");
  });

  it(".npmrc hardens the supply chain", () => {
    const result = spawnSync("npm", ["config", "list", "--json"], {
      encoding: "utf8",
    });
    const config: unknown = JSON.parse(result.stdout);
    assertIsObject(config, "npm config must be an object");

    assert.partialDeepStrictEqual(config, {
      "allow-git": "none",
      "allow-remote": "none",
      "engine-strict": true,
      "ignore-scripts": true,
      "save-exact": true,
    });

    const minReleaseAge = config["min-release-age"];
    assertIsNumber(minReleaseAge, "min-release-age must be a number");
    assert.ok(
      minReleaseAge >= MINIMUM_RELEASE_AGE_IN_DAYS,
      `min-release-age must be at least ${String(MINIMUM_RELEASE_AGE_IN_DAYS)} days, got ${String(minReleaseAge)}`,
    );
  });

  it(".npmrc rejects git dependencies", () => {
    const result = installDependency(
      "git+https://github.com/owner/repository.git",
    );

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /EALLOWGIT/u);
  });

  it(".npmrc rejects remote tarball dependencies", () => {
    const result = installDependency("https://example.com/dependency.tgz");

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /EALLOWREMOTE/u);
  });

  it(".npmrc keeps dependencies from running install scripts", () => {
    using project = createProjectWithDependency("file:./dependency", {
      "dependency/package.json": JSON.stringify({
        name: "dependency",
        version: "1.0.0",
        scripts: { postinstall: INSTALL_SCRIPT },
      }),
    });

    const result = project.run("npm", NPM_INSTALL_ARGS);

    assert.equal(result.status, 0, result.stderr);
    assert.ok(
      !existsSync(join(project.directory, INSTALL_SCRIPT_MARKER)),
      "the install script must not run",
    );
  });

  it("@types/node matches the major version of the Node.js runtime, so that types only offer APIs that exist at runtime", () => {
    const [typesMajor] = packageJson.devDependencies["@types/node"].split(".");
    const [runtimeMajor] = process.versions.node.split(".");

    assert.equal(typesMajor, runtimeMajor);
  });

  it("package.json engines.node lower bound matches the major version of the Node.js runtime, so that the declared minimum stays in step with the Dev Container", () => {
    const [, engineMajor] = /^>=(\d+)/u.exec(packageJson.engines.node) ?? [];
    const [runtimeMajor] = process.versions.node.split(".");

    assert.equal(engineMajor, runtimeMajor);
  });

  it(".npmrc makes installations fail without NPM_REGISTRY, so that installations only work inside the Dev Container", () => {
    const result = spawnSync("npm", ["install", "--dry-run"], {
      encoding: "utf8",
      env: { ...process.env, NPM_REGISTRY: "" },
    });

    assert.notEqual(result.status, 0);
  });
});
