import path from "node:path";

import { defineConfig, readDir } from "@soubi/runtime";

const here = import.meta.dirname;

const config = defineConfig({
  author: "Soubi Examples",
  description:
    "A multi-subagent diff-review pipeline that re-injects doctrine after compaction.",
  files: readDir(path.join(here, "scripts"), { prefix: "scripts" }),
  id: "diff-river",
  marketplace: {
    category: "code-review",
    keywords: ["diff", "review", "subagents"],
  },
  mcpServers: {
    github: {
      transport: "http",
      url: "https://api.githubcopilot.com/mcp/",
    },
  },
  version: "0.1.0",
});

export default config;
