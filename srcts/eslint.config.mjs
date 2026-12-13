// The rules of spec 8.2 and 12.3 for the front end. tools/check_rebuild_rules.R
// checks the same things in CI without node; test/rules.test.ts keeps the two
// tables (MODULE_DEPS and the one below) the same.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import importX from "eslint-plugin-import-x";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";

// module -> the modules it may import (spec 8.2). `builder*` modules may
// import every shared module; no shared module may import a `builder*` one.
export const MODULE_DEPS = {
  protocol: [],
  store: ["protocol"],
  dataset: ["protocol", "store"],
  state: ["protocol", "dataset"],
  derive: ["protocol", "dataset", "state"],
  render: ["protocol", "state", "derive"],
  interact: ["protocol", "state", "derive"],
  layout: ["protocol", "state", "derive"],
  charts: ["protocol", "state", "derive"],
  ui: ["protocol", "state", "derive", "layout", "charts", "interact"],
  pages: [
    "protocol", "store", "dataset", "state", "derive", "render", "interact",
    "layout", "charts", "ui", "bridge",
  ],
  bridge: ["protocol", "dataset", "state"],
};

const SHARED = Object.keys(MODULE_DEPS);
const MAX_LINES = 800;

const noShiny = {
  selector: "MemberExpression[object.name='Shiny']",
  message: "only the bridge module may use Shiny.* (spec 8.2)",
};
const noFetch = {
  selector:
    "CallExpression[callee.name='fetch'], CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name='fetch']",
  message: "only the store module may call fetch() (spec 8.2)",
};
const noContext = {
  selector: "CallExpression[callee.property.name='getContext']",
  message: "only the render module may call getContext() (spec 8.2)",
};
const noWasm = {
  selector: "MemberExpression[object.name='WebAssembly']",
  message: "only the store module may use WebAssembly.* (spec 8.2)",
};
const noGlobalWrite = {
  selector:
    "AssignmentExpression[left.object.name=/^(window|globalThis)$/]",
  message: "do not write globals; only the probe in bridge may (spec 11)",
};

function restricted(...allowed) {
  const all = [noShiny, noFetch, noContext, noWasm, noGlobalWrite];
  const skip = new Set(allowed);
  return all.filter((r) => !skip.has(r));
}

// the import patterns a module must not use
function directionPatterns(mod) {
  const ok = new Set([mod, ...(MODULE_DEPS[mod] ?? [])]);
  const group = SHARED.filter((m) => !ok.has(m)).flatMap((m) => [
    `**/${m}`,
    `**/${m}/**`,
    `@cnx/${m}`,
    `@cnx/${m}/**`,
  ]);
  const builder = [
    "**/builder",
    "**/builder/**",
    "**/builder-*",
    "**/builder-*/**",
    "@cnx/builder",
    "@cnx/builder/**",
    "@cnx/builder-*",
    "@cnx/builder-*/**",
  ];
  return [
    {
      group: [...group, ...builder],
      message: `module '${mod}' must not import this module (spec 8.2)`,
    },
  ];
}

export default tseslint.config(
  { ignores: ["node_modules/**", "test/fixtures/**", "../inst/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { "import-x": importX },
    settings: {
      "import-x/extensions": [".ts", ".tsx", ".js", ".mjs"],
      "import-x/parsers": { "@typescript-eslint/parser": [".ts", ".tsx"] },
      "import-x/resolver-next": [createTypeScriptImportResolver({ project: "./tsconfig.json" })],
    },
    rules: {
      "max-lines": ["error", { max: MAX_LINES, skipBlankLines: false, skipComments: false }],
      "import-x/no-cycle": ["error", { maxDepth: Infinity }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-restricted-syntax": ["error", ...restricted()],
    },
  },
  ...SHARED.map((mod) => ({
    files: [`src/${mod}/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": ["error", { patterns: directionPatterns(mod) }],
      "no-restricted-syntax": [
        "error",
        ...restricted(
          mod === "bridge" ? noShiny : undefined,
          mod === "store" ? noFetch : undefined,
          mod === "store" ? noWasm : undefined,
          mod === "render" ? noContext : undefined,
        ),
      ],
    },
  })),
  {
    // the main thread does not inflate or decode: only the worker files of the
    // store use the decoders of the protocol module (spec 8.5)
    files: ["src/store/**/*.ts"],
    ignores: ["src/store/worker-core.ts", "src/store/worker.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...directionPatterns("store").flatMap((p) => p.group).map((g) => ({
              group: [g],
              message: "module 'store' must not import this module (spec 8.2)",
            })),
            {
              group: ["@cnx/protocol", "@cnx/protocol/**", "**/protocol", "**/protocol/**"],
              allowTypeImports: true,
              message: "the main thread only uses the types of the protocol module (spec 8.5)",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/builder*/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...restricted(),
      ],
    },
  },
  {
    files: ["scripts/**/*.mjs", "*.mjs"],
    languageOptions: { globals: { console: "readonly", process: "readonly" } },
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["test/**/*.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
);
