import path from "node:path";

import { defineConfig, readDir, readTextFrom } from "soubi";

const here = import.meta.dirname;

const config = defineConfig({
  author: {
    name: "Ory Corp",
    url: "https://github.com/ory",
  },
  description:
    "Precise local semantic code search via MCP. Indexes your codebase with Go AST parsing, embeds with Ollama or LM Studio, and exposes vector search to Claude through an MCP server — no cloud, no npm.",
  files: [
    ...readDir(path.join(here, "scripts"), { prefix: "scripts" }),
    {
      contents: readTextFrom(here, ".release-please-manifest.json"),
      path: ".release-please-manifest.json",
    },
  ],
  harnessDefaults: {
    claude: {
      mcp: "manifest",
    },
    cursor: {
      manifest: {
        description:
          "Precise local semantic code search via MCP. Indexes your codebase with Go AST parsing, embeds with Ollama or LM Studio, and exposes semantic search directly in Cursor.",
        displayName: "Lumen",
        hooks: "./hooks/hooks-cursor.json",
        keywords: [
          "semantic-search",
          "code-index",
          "mcp",
          "cursor",
          "ollama",
          "rag",
        ],
        mcpServers: "./.cursor/mcp.json",
        skills: "./skills/",
      },
    },
  },
  id: "lumen",
  marketplace: {
    homepage: "https://github.com/ory/lumen",
    keywords: [
      "semantic-search",
      "code-index",
      "mcp",
      "embeddings",
      "ollama",
      "rag",
    ],
    license: "Apache-2.0",
    repository: "https://github.com/ory/lumen",
  },
  mcpServers: {
    lumen: {
      args: ["stdio"],
      command: `\${PLUGIN_ROOT}/scripts/run`,
    },
  },
  version: "0.0.41",
});

export default config;
