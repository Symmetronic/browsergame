import { assertIsObject } from "#/tests/utils/assert.ts";
import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

interface Violation {
  readonly description: string;
  readonly rule: string;
  readonly source: string;
  readonly file?: string;
}

const VIOLATIONS: readonly Violation[] = [
  {
    description: "comments",
    rule: "code-over-comments/no-comments",
    source: `/** The value. */
      export const value = 1;`,
  },
  {
    description: "debug output",
    rule: "no-console",
    source: `console.log("debug output");`,
  },
  {
    description: "inline comments that disable rules",
    rule: "no-console",
    source: `// eslint-disable-next-line no-console
      console.log("debug output");`,
  },
  {
    description: "relative imports",
    rule: "no-restricted-imports",
    source: `export { value } from "./value.ts";`,
  },
  {
    description: "type assertions",
    rule: "@typescript-eslint/consistent-type-assertions",
    source: `export const text = String(1) as "1";`,
  },
  {
    description: "the any type",
    rule: "@typescript-eslint/no-explicit-any",
    source: `export function describe(input: any): string { return String(input); }`,
  },
  {
    description: "floating promises",
    rule: "@typescript-eslint/no-floating-promises",
    source: `Promise.reject(new Error("unhandled"));`,
  },
  {
    description: "magic numbers",
    rule: "@typescript-eslint/no-magic-numbers",
    source: `export function toCents(euros: number): number { return euros * 100; }`,
  },
  {
    description: "loose equality",
    rule: "eqeqeq",
    source: `export function isEmpty(text: string): boolean { return text == ""; }`,
  },
  {
    description: "enum members without a value",
    rule: "no-restricted-syntax",
    source: `export enum Direction { Up, Down }`,
  },
  {
    description: "enum members with a numeric value",
    rule: "no-restricted-syntax",
    source: `export enum Level { Low = 1 }`,
  },
  {
    description: "imports from another game",
    rule: "boundaries/dependencies",
    file: "src/games/alpha/rules.ts",
    source: `export { rules } from "#/src/games/beta/rules.ts";`,
  },
  {
    description: "imports from a game into the platform",
    rule: "boundaries/dependencies",
    file: "src/platform/rules.ts",
    source: `export { rules } from "#/src/games/beta/rules.ts";`,
  },
  {
    description: "imports from the platform into a game",
    rule: "boundaries/dependencies",
    file: "src/games/alpha/lobby.ts",
    source: `export { lobby } from "#/src/platform/lobby.ts";`,
  },
];

const ARCHITECTURE_FILES: Readonly<Record<string, string>> = {
  "src/kit/value.ts": "export const value = 1;\n",
  "src/platform/lobby.ts": "export const lobby = 1;\n",
  "src/games/beta/rules.ts": "export const rules = 1;\n",
  "src/games/alpha/clean.ts": `import { value } from "#/src/kit/value.ts";

export const copy = value;
`,
};

const CLEAN_SOURCE = `import { value } from "#/src/value.ts";

export const copy = value;

export enum Direction {
  Up = "up",
  Down = "down",
}
`;

function violationFile(index: number): string {
  return VIOLATIONS[index]?.file ?? `src/violation-${String(index)}.ts`;
}

function lintFixtureProject(): ReadonlyMap<string, readonly unknown[]> {
  using project = createFixtureProject({
    filesCopiedFromRepository: [
      "eslint.config.ts",
      "package.json",
      "tsconfig.json",
    ],
    linkNodeModules: true,
    filesToWrite: {
      "src/value.ts": "export const value = 1;\n",
      "src/clean.ts": CLEAN_SOURCE,
      ...ARCHITECTURE_FILES,
      ...Object.fromEntries(
        VIOLATIONS.map(({ source }, index) => [violationFile(index), source]),
      ),
    },
  });

  const result = project.run("eslint", ["--format", "json", "src"]);
  const reports: unknown = JSON.parse(result.stdout);
  assert.ok(Array.isArray(reports), result.stderr);

  return new Map(
    reports.map((report: unknown) => {
      assertIsObject(report, "ESLint must report an object per file");
      assert.ok(Array.isArray(report["messages"]));
      const file = String(report["filePath"]).slice(
        project.directory.length + 1,
      );
      const rules = report["messages"].map((message: unknown) => {
        assertIsObject(message, "ESLint must report message objects");
        return message["ruleId"];
      });
      return [file, rules];
    }),
  );
}

describe("linting", () => {
  describe("eslint", () => {
    const rulesByFile = lintFixtureProject();

    it("eslint.config.ts accepts clean code", () => {
      assert.deepEqual(rulesByFile.get("src/clean.ts"), []);
    });

    it("eslint.config.ts lets a game import src/kit", () => {
      assert.deepEqual(rulesByFile.get("src/games/alpha/clean.ts"), []);
    });

    for (const [index, { description, rule }] of VIOLATIONS.entries()) {
      it(`eslint.config.ts rejects ${description}`, () => {
        assert.ok(
          rulesByFile.get(violationFile(index))?.includes(rule),
          `${rule} must be reported, got ${JSON.stringify(rulesByFile.get(violationFile(index)))}`,
        );
      });
    }
  });

  describe("knip", () => {
    it("knip rejects unused files and dependencies", () => {
      using project = createFixtureProject({
        linkNodeModules: true,
        filesToWrite: {
          "package.json": JSON.stringify({
            name: "fixture",
            type: "module",
            private: true,
            dependencies: { "unused-dependency": "1.0.0" },
          }),
          "src/index.ts": "export const value = 1;\n",
          "src/unused.ts": "export const unused = 1;\n",
        },
      });

      const result = project.run("knip", []);

      assert.notEqual(result.status, 0);
      assert.match(result.stdout, /src\/unused\.ts/u);
      assert.match(result.stdout, /unused-dependency/u);
    });
  });
});
