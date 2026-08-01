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
    "examples/linear-marketplace/upstream/**",
    "examples/mattpocock-skills/skills/**",
    "packages/soubi/CHANGELOG.md",
  ],
});
