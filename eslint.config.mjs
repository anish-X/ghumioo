import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Archived Node audit tools use the explicit CommonJS file extension.
    files: ["docs/production/phase-6/*/evidence/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    ".local-demo/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "references/**",
    ".playwright-cli/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
