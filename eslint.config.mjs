import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig(
  globalIgnores([
    "**/dist/**",
    "**/node_modules/**",
    "ml/.venv/**",
    "tmp/**",
    "temp/quality/browsers/**",
    ".npm/**",
  ]),
  {
    files: ["**/*.{js,mjs,ts,tsx}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  { files: ["**/*.{ts,tsx}"], extends: tseslint.configs.recommended },
  { files: ["frontend/src/**/*.{ts,tsx}"], languageOptions: { globals: globals.browser } },
  { files: ["tests/browser/*.mjs"], languageOptions: { globals: globals.browser } },
);
