import js from "@eslint/js";
import type { Rule } from "eslint";
import prettierConfig from "eslint-config-prettier/flat";
import { importX } from "eslint-plugin-import-x";
import { defineConfig, globalIgnores } from "eslint/config";
import { basename } from "node:path";
import tseslint from "typescript-eslint";

type Config = Parameters<typeof defineConfig>[number];

const MAX_DEPTH = 3;

const SOURCE_FILES = "src/**/*.ts";

const TEST_FILES = "tests/**/*.ts";

const MODULE_FILES = [SOURCE_FILES, "tests/utils/**/*.ts"];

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

function moduleNameOf(filename: string): string {
  return basename(filename)
    .replace(/\.[^.]*$/u, "")
    .split(/[-.]/u)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

function declaredNameOf(node: unknown): string {
  if (
    typeof node === "object" &&
    node !== null &&
    "id" in node &&
    typeof node.id === "object" &&
    node.id !== null &&
    "name" in node.id &&
    typeof node.id.name === "string"
  ) {
    return node.id.name;
  }
  return "";
}

function declaredNamesOf(declaration: object): readonly string[] {
  if (
    "declarations" in declaration &&
    Array.isArray(declaration.declarations)
  ) {
    return declaration.declarations.map((declarator: unknown) =>
      declaredNameOf(declarator),
    );
  }
  return [declaredNameOf(declaration)];
}

const singleExport: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      name: 'Export only "{{moduleName}}", named after this module, and reach everything else through it, e.g. {{moduleName}}.member or {{moduleName}}.Type.',
      form: 'Export "{{moduleName}}" by declaring it, e.g. export const {{moduleName}} = { ... }, not with export default, export * or export { ... }.',
    },
    schema: [],
  },
  create(context) {
    const moduleName = moduleNameOf(context.filename);
    return {
      ExportDefaultDeclaration(node) {
        context.report({ node, messageId: "form", data: { moduleName } });
      },
      ExportAllDeclaration(node) {
        context.report({ node, messageId: "form", data: { moduleName } });
      },
      ExportNamedDeclaration(node) {
        if (!node.declaration) {
          context.report({ node, messageId: "form", data: { moduleName } });
          return;
        }
        if (
          declaredNamesOf(node.declaration).some((name) => name !== moduleName)
        ) {
          context.report({ node, messageId: "name", data: { moduleName } });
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
    name: "narrow-modules",
    files: MODULE_FILES,
    plugins: {
      "narrow-modules": { rules: { "single-export": singleExport } },
    },
    rules: {
      "narrow-modules/single-export": "error",
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
    },
  },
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
  ...stylisticConfigs,
  prettierConfig,
);
