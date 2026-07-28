import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns || []),
    ".agents/**",
    ".cursor/**",
    ".tegami/**",
    ".claude/**",
    ".codex/**",
    "packages/soubi/CHANGELOG.md",
  ],
});
