import { tegami } from "tegami";
import { createCli } from "tegami/cli";
import { github } from "tegami/plugins/github";

/**
 * Tegami release configuration for the Soubi monorepo.
 *
 * Pending changelog entries live in `.tegami/*.md`; the publish lock lives at
 * `.tegami/publish-lock.yaml`. Run `pnpm tegami` for the interactive prompt,
 * `pnpm tegami version` / `pnpm tegami publish` locally, or `pnpm tegami ci`
 * from GitHub Actions on `main`.
 *
 * All publishable `@soubi/*` packages belong to the `soubi` group so they bump
 * together (the closest analog to Changesets' `fixed`/`linked`). The `docs` app
 * and the `diff-river` example are private and excluded from the graph.
 */
const SOUBI_PACKAGES = [
  "@soubi/core",
  "@soubi/compiler",
  "@soubi/runtime",
  "@soubi/cli",
  "@soubi/adapter-claude",
  "@soubi/adapter-codex",
  "@soubi/adapter-opencode",
  "@soubi/adapter-gemini",
  "@soubi/adapter-cursor",
  "@soubi/adapter-copilot",
  "@soubi/adapter-windsurf",
  "@soubi/adapter-pi",
] as const;

const paper = tegami({
  groups: {
    soubi: {
      // Bump every member by the same type when one is bumped (≈ Changesets `fixed`).
      syncBump: true,
      // One git tag + GitHub release per coordinated release.
      syncGitTag: true,
    },
  },
  ignore: ["docs", "diff-river"],
  packages: Object.fromEntries(
    SOUBI_PACKAGES.map((name) => [name, { group: "soubi" as const }])
  ),
  plugins: [
    github({
      repo: "tarkaworks/soubi",
      versionPr: { base: "main" },
    }),
  ],
});

void createCli(paper).parseAsync();
