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
 * `soubi` is the only publishable package. Core, compiler, runtime, and
 * adapters remain private workspaces bundled into its public entry points.
 */
const paper = tegami({
  groups: {
    soubi: {
      // Keep the group alias so existing pending entries remain valid.
      syncBump: true,
      // One git tag + GitHub release per coordinated release.
      syncGitTag: true,
    },
  },
  ignore: ["docs", "diff-river"],
  packages: {
    soubi: { group: "soubi" },
  },
  plugins: [
    github({
      repo: "tarkaworks/soubi",
      versionPr: { base: "main" },
    }),
  ],
});

void createCli(paper).parseAsync();
