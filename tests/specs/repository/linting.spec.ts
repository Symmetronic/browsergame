import { Assert } from "#/tests/utils/assert.ts";
import { FixtureProject } from "#/tests/utils/fixture-project.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

interface Violation {
  readonly description: string;
  readonly rule: string;
  readonly source: string;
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
    description: "exports not named after the module",
    rule: "narrow-modules/single-export",
    source: `export const value = 1;`,
  },
  {
    description: "default exports",
    rule: "narrow-modules/single-export",
    source: `export default 1;`,
  },
  {
    description: "re-exports",
    rule: "narrow-modules/single-export",
    source: `export * from "#/src/value.ts";`,
  },
  {
    description: "export lists",
    rule: "narrow-modules/single-export",
    source: `const value = 1;
      export { value };`,
  },
  {
    description: "namespaces with runtime code",
    rule: "@typescript-eslint/no-namespace",
    source: `export namespace Values { export const one = 1; }`,
  },
];

const CLEAN_SOURCE = `import { Value } from "#/src/value.ts";

enum Direction {
  Up = "up",
  Down = "down",
}

export interface Clean {
  readonly direction: Direction;
}

export declare namespace Clean {
  type Copy = typeof Value;
}

export const Clean = { copy: Value, up: Direction.Up } as const;
`;

function violationFile(index: number): string {
  return `src/violation-${String(index)}.ts`;
}

function lintFixtureProject(): ReadonlyMap<string, readonly unknown[]> {
  using project = FixtureProject.create({
    filesCopiedFromRepository: [
      "eslint.config.ts",
      "package.json",
      "tsconfig.json",
    ],
    linkNodeModules: true,
    filesToWrite: {
      "src/value.ts": "export const Value = 1;\n",
      "src/clean.ts": CLEAN_SOURCE,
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
      Assert.isObject(report, "ESLint must report an object per file");
      assert.ok(Array.isArray(report["messages"]));
      const file = String(report["filePath"]).slice(
        project.directory.length + 1,
      );
      const rules = report["messages"].map((message: unknown) => {
        Assert.isObject(message, "ESLint must report message objects");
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
      using project = FixtureProject.create({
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
