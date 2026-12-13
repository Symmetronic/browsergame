import { createFixtureProject } from "#/tests/utils/fixture-project.ts";
import assert from "node:assert/strict";
import type { SpawnSyncReturns } from "node:child_process";
import { describe, it } from "node:test";

interface Violation {
  readonly description: string;
  readonly error: string;
  readonly source: string;
}

const VIOLATIONS: readonly Violation[] = [
  {
    description:
      "type imports without the type modifier, so that Node.js does not import types at runtime",
    error: "TS1484",
    source: `import { Shape } from "./shape.ts";
      export const shapes: Shape[] = [];`,
  },
  {
    description: "implicit any",
    error: "TS7006",
    source: `export function double(value) { return value; }`,
  },
  {
    description: "unchecked null",
    error: "TS18047",
    source: `export function size(text: string | null): number { return text.length; }`,
  },
  {
    description: "unchecked indexed access",
    error: "TS2322",
    source: `export function first(items: readonly string[]): string { return items[0]; }`,
  },
  {
    description: "undefined for optional properties",
    error: "TS2375",
    source: `interface Options { readonly name?: string }
      export const options: Options = { name: undefined };`,
  },
  {
    description: "missing returns",
    error: "TS7030",
    source: `export function sign(value: number): string | undefined {
        if (value) { return "non-zero"; }
      }`,
  },
  {
    description: "unused locals",
    error: "TS6133",
    source: `const unused = "";
      export {};`,
  },
  {
    description: "property access on index signatures",
    error: "TS4111",
    source: `export function port(env: Readonly<Record<string, string>>): string | undefined {
        return env.PORT;
      }`,
  },
  {
    description: "overrides without the override modifier",
    error: "TS4114",
    source: `class Base { greet(): string { return ""; } }
      export class Child extends Base { greet(): string { return "child"; } }`,
  },
  {
    description: "unchecked caught errors",
    error: "TS18046",
    source: `export function message(action: () => void): string {
        try { action(); return ""; } catch (error) { return error.message; }
      }`,
  },
];

const ERASABLE_SYNTAX = `
  import { type Shape } from "./shape.ts";
  export const DIRECTION = { Up: "Up", Down: "Down" } as const;
  export type Direction = keyof typeof DIRECTION;
  export class Figure {
    readonly shape: Shape;
    constructor(shape: Shape) { this.shape = shape; }
  }
`;

const ENUM_SYNTAX = `export enum Direction { Up = "up", Down = "down" }`;

const ENUM_SPEC = `
  import assert from "node:assert/strict";
  import { it } from "node:test";
  import { Direction } from "../../src/direction.ts";
  it("runs enums", () => { assert.equal(Direction.Up, "up"); });
`;

function runTestScriptOnEnum(): SpawnSyncReturns<string> {
  using project = createFixtureProject({
    filesCopiedFromRepository: ["package.json"],
    linkNodeModules: true,
    filesToWrite: {
      "src/direction.ts": ENUM_SYNTAX,
      "tests/specs/enum.spec.ts": ENUM_SPEC,
    },
  });

  return project.run("env", ["-u", "NODE_TEST_CONTEXT", "npm", "test"]);
}

function violationFile(index: number): string {
  return `violation-${String(index)}.ts`;
}

function typeCheckFixtureProject(): string {
  using project = createFixtureProject({
    filesCopiedFromRepository: ["package.json", "tsconfig.json"],
    linkNodeModules: true,
    filesToWrite: {
      "shape.ts": "export interface Shape { readonly area: number }",
      "erasable.ts": ERASABLE_SYNTAX,
      "enum.ts": ENUM_SYNTAX,
      ...Object.fromEntries(
        VIOLATIONS.map(({ source }, index) => [violationFile(index), source]),
      ),
    },
  });

  return project.run("tsc", ["--pretty", "false"]).stdout;
}

describe("typescript", () => {
  const output = typeCheckFixtureProject();

  it("tsconfig.json accepts syntax that Node.js can strip", () => {
    assert.doesNotMatch(output, /^erasable\.ts/mu, output);
  });

  it("tsconfig.json accepts enums", () => {
    assert.doesNotMatch(output, /^enum\.ts/mu, output);
  });

  it("npm test runs code with enums, so that the runtime supports what tsconfig.json accepts", () => {
    const result = runTestScriptOnEnum();

    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  for (const [index, { description, error }] of VIOLATIONS.entries()) {
    it(`tsconfig.json rejects ${description}`, () => {
      assert.match(
        output,
        new RegExp(
          `^${violationFile(index)}\\(\\d+,\\d+\\): error ${error}:`,
          "mu",
        ),
        output,
      );
    });
  }
});
