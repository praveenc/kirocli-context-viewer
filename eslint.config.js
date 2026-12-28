// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

// Only Node built-ins (with the node: prefix) and relative imports are allowed at run time
// in core and server. Type-only imports are erased and do not count.
const nodeOnly = {
  regex: "^(?!node:|\\.{1,2}/).*",
  message: "src/core and src/server use the Node standard library only (import with the node: prefix).",
  allowTypeImports: true,
};

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "coverage/", "tmp/", "evidence/", "context/", "test-results/", "playwright-report/", "fixtures/store/", "fixtures/golden/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // fast-check 5 returns a promise from fc.assert; an unawaited assert passes every test.
    files: ["tests/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", { selector: "ExpressionStatement > CallExpression[callee.object.name='fc'][callee.property.name='assert']", message: "await fc.assert(...)" }],
    },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          nodeOnly,
          { regex: "(^|/)(server|web|cli)(/|$)", message: "src/core must not import src/server, src/web or src/cli." },
          { regex: "^node:(http|https|http2|net|tls|dgram)$", message: "src/core has no dependency on Node networking." },
        ],
      }],
    },
  },
  {
    files: ["src/server/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [nodeOnly, { regex: "(^|/)(web|cli)(/|$)", message: "src/server must not import src/web or src/cli." }],
      }],
    },
  },
  {
    // An unhandled rejection stops Node, so every promise that nobody awaits needs a rejection handler (D-121).
    files: ["src/core/**/*.ts", "src/server/**/*.ts", "src/cli/**/*.ts"],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "no-restricted-syntax": ["error", { selector: "UnaryExpression[operator='void'] > CallExpression:not([callee.property.name='catch'])", message: "void hides an unhandled rejection. End the chain with .catch(...) or then(ok, failed)." }],
    },
  },
  { files: ["site/**/*.js"], languageOptions: { globals: { ...globals.browser } } },
  {
    files: ["src/web/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ regex: "(^|/)(server|cli)(/|$)|^node:", message: "src/web must not import server, cli or Node modules." }],
      }],
    },
  },
);
