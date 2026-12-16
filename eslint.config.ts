import js from "@eslint/js";
import type { Rule } from "eslint";
import prettierConfig from "eslint-config-prettier/flat";
import { createConfig as boundariesConfig } from "eslint-plugin-boundaries/config";
import { importX } from "eslint-plugin-import-x";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

type Config = Parameters<typeof defineConfig>[number];

const MAX_DEPTH = 3;

const SOURCE_FILES = "src/**/*.ts";

const TEST_FILES = "tests/**/*.ts";

const RELATIVE_IMPORTS = {
  regex: String.raw`^\.\.?/`,
  message: 'Import with the "#/" alias, e.g. "#/src/module.ts".',
};

const NON_STRING_ENUM_MEMBERS = {
  selector: String.raw`TSEnumMember:not([initializer.type="Literal"][initializer.raw=/^["']/u])`,
  message:
    'Give every enum member a string value, e.g. Up = "up", so that values stay readable and enums have no reverse mapping.',
};

const noComments: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      comment:
        "State it in code: a name, a function or a test. Put the reason behind a decision in the commit message.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.loc) {
            context.report({ loc: comment.loc, messageId: "comment" });
          }
        }
      },
    };
  },
};

const recommendedConfigs: Config[] = [
  globalIgnores(
    ["node_modules/", "dist/", "build/", "coverage/"],
    "global-ignores",
  ),
  {
    name: "eslint-configuration",
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    linterOptions: {
      noInlineConfig: true,
    },
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    name: "safe-types",
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-check": true,
          "ts-expect-error": true,
          "ts-ignore": true,
          "ts-nocheck": true,
        },
      ],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      eqeqeq: "error",
    },
  },
  {
    name: "node-test",
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            { from: "package", package: "node:test", name: ["describe", "it"] },
          ],
        },
      ],
    },
  },
  importX.flatConfigs.errors,
  importX.flatConfigs.typescript,
  {
    name: "correct-imports",
    rules: {
      "import-x/no-cycle": "error",
      "import-x/no-self-import": "error",
    },
  },
  {
    name: "absolute-imports",
    files: [SOURCE_FILES, TEST_FILES],
    rules: {
      "no-restricted-imports": ["error", { patterns: [RELATIVE_IMPORTS] }],
    },
  },
];

const SAME_GAME = { game: "{{ from.element.captured.game }}" };

const architectureConfigs: Config[] = [
  {
    name: "boundaries-resolver",
    files: [SOURCE_FILES, TEST_FILES],
    settings: {
      "import/resolver": { typescript: { alwaysTryTypes: true } },
    },
  },
  boundariesConfig({
    name: "independent-games",
    files: [SOURCE_FILES, TEST_FILES],
    settings: {
      "boundaries/elements": [
        { type: "kit", pattern: "src/kit", partialMatch: false },
        { type: "platform", pattern: "src/platform", partialMatch: false },
        {
          type: "game",
          pattern: "src/games/*",
          capture: ["game"],
          partialMatch: false,
        },
        {
          type: "game-tests",
          pattern: "tests/specs/games/*",
          capture: ["game"],
        },
        { type: "kit-tests", pattern: "tests/specs/kit", partialMatch: false },
        {
          type: "platform-tests",
          pattern: "tests/specs/platform",
          partialMatch: false,
        },
        {
          type: "repository-tests",
          pattern: "tests/specs/repository",
          partialMatch: false,
        },
        { type: "test-utils", pattern: "tests/utils", partialMatch: false },
        { type: "entry", pattern: "src", partialMatch: false },
      ],
      "boundaries/files": [
        { pattern: "src/main.ts", category: "main" },
        { pattern: "src/catalog.ts", category: "catalog" },
        { pattern: "src/games/*/manifest.ts", category: "manifest" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          message:
            "Keep games independent: a game uses only its own folder and src/kit, the platform never reaches into a game, and src/catalog.ts lists games only through their manifest.ts.",
          policies: [
            {
              from: {
                element: { type: "entry" },
                file: { categories: "main" },
              },
              allow: { to: { element: { types: ["entry", "platform"] } } },
            },
            {
              from: {
                element: { type: "entry" },
                file: { categories: "catalog" },
              },
              allow: [
                { to: { element: { type: "kit" } } },
                {
                  to: {
                    element: { type: "game" },
                    file: { categories: "manifest" },
                  },
                },
              ],
            },
            {
              from: { element: { types: ["kit", "platform"] } },
              allow: {
                to: {
                  element: { types: ["kit", "{{ from.element.types.[0] }}"] },
                },
              },
            },
            {
              from: { element: { type: "game" } },
              allow: [
                { to: { element: { type: "kit" } } },
                { to: { element: { type: "game", captured: SAME_GAME } } },
              ],
            },
            {
              from: { element: { type: "game-tests" } },
              allow: [
                { to: { element: { types: ["kit", "test-utils"] } } },
                { to: { element: { type: "game", captured: SAME_GAME } } },
                {
                  to: { element: { type: "game-tests", captured: SAME_GAME } },
                },
              ],
            },
            {
              from: { element: { type: "kit-tests" } },
              allow: { to: { element: { type: "kit" } } },
            },
            {
              from: { element: { type: "platform-tests" } },
              allow: {
                to: { element: { types: ["kit", "platform", "test-utils"] } },
              },
            },
            {
              from: { element: { types: ["repository-tests", "test-utils"] } },
              allow: {
                to: { element: { types: ["kit", "platform", "test-utils"] } },
              },
            },
          ],
        },
      ],
    },
  }),
];

const stylisticConfigs: Config[] = [
  {
    name: "code-over-comments",
    plugins: {
      "code-over-comments": { rules: { "no-comments": noComments } },
    },
    rules: {
      "code-over-comments/no-comments": "error",
    },
  },
  tseslint.configs.stylisticTypeChecked,
  {
    name: "clean-imports",
    rules: {
      "import-x/no-duplicates": "error",
      "import-x/no-useless-path-segments": "error",
    },
  },
  {
    name: "string-enums",
    rules: {
      "no-restricted-syntax": ["error", NON_STRING_ENUM_MEMBERS],
    },
  },
  {
    name: "limit-mutations",
    rules: {
      "@typescript-eslint/prefer-readonly": "error",
      "no-param-reassign": ["error", { props: true }],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  {
    name: "no-debug-output",
    rules: {
      "no-alert": "error",
      "no-console": "error",
      "no-debugger": "error",
    },
  },
  {
    name: "no-magic-numbers",
    rules: {
      "@typescript-eslint/no-magic-numbers": [
        "error",
        {
          ignore: [-1, 0, 1],
          ignoreEnums: true,
          ignoreReadonlyClassProperties: true,
        },
      ],
    },
  },
  {
    name: "readability",
    rules: {
      "max-depth": ["error", MAX_DEPTH],
      "no-else-return": "error",
      "no-nested-ternary": "error",
    },
  },
];

export default defineConfig(
  ...recommendedConfigs,
  ...architectureConfigs,
  ...stylisticConfigs,
  prettierConfig,
);
