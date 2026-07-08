import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, readDir } from "@soubi/runtime";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  id: "diff-river",
  description: "A multi-subagent diff-review pipeline that re-injects doctrine after compaction.",
  version: "0.1.0",
  author: "Soubi Examples",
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
  files: readDir(path.join(here, "scripts"), { prefix: "scripts" }),
});
