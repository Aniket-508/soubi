import path from "node:path";

import { defineConfig, readTextFrom } from "soubi";

const here = import.meta.dirname;

interface UpstreamClaudeManifest extends Record<string, unknown> {
  skills: string[];
}

const upstreamClaudeManifestContents = readTextFrom(
  here,
  "upstream/claude-plugin.json"
);
const upstreamClaudeMarketplaceContents = readTextFrom(
  here,
  "upstream/claude-marketplace.json"
);
const upstreamClaudeManifest = JSON.parse(
  upstreamClaudeManifestContents
) as UpstreamClaudeManifest;
const upstreamClaudeMarketplace = JSON.parse(
  upstreamClaudeMarketplaceContents
) as Record<string, unknown>;
const claudeSkillPaths = Object.fromEntries(
  upstreamClaudeManifest.skills.map((skillPath) => [
    path.posix.basename(skillPath),
    skillPath,
  ])
);

const nativeSkillHarnesses = [
  "claude",
  "codex",
  "gemini",
  "opencode",
  "cursor",
  "copilot",
  "windsurf",
  "pi",
  "hermes",
  "kiro",
  "amp",
  "droid",
  "omp",
  "devin",
  "kimi",
  "qoder",
  "kilo",
  "mastracode",
  "grok",
  "antigravity",
] as const;

const config = defineConfig({
  author: {
    name: "Matt Pocock",
    url: "https://www.aihero.dev",
  },
  description:
    "Matt Pocock's agent skills for real engineering — grilling, spec/ticket flows, TDD, code review, domain modelling and more. Plug-and-play, not vibe coding.",
  files: [
    {
      contents: readTextFrom(here, "LICENSE"),
      path: "LICENSE",
    },
  ],
  harnessDefaults: {
    claude: {
      manifest: upstreamClaudeManifest,
      manifestContents: upstreamClaudeManifestContents,
      marketplace: upstreamClaudeMarketplace,
      marketplaceContents: upstreamClaudeMarketplaceContents,
      preserveSkillMarkdown: true,
      skillPaths: claudeSkillPaths,
    },
  },
  harnesses: [...nativeSkillHarnesses],
  id: "mattpocock-skills",
  marketplace: {
    homepage: "https://www.aihero.dev/s/skills-newsletter",
    keywords: [
      "engineering",
      "skills",
      "tdd",
      "code-review",
      "grilling",
      "domain-modeling",
      "productivity",
    ],
    license: "MIT",
    repository: "https://github.com/mattpocock/skills",
  },
  version: "1.2.0",
});

export default config;
