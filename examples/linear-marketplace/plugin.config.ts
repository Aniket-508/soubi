import { readFileSync } from "node:fs";
import path from "node:path";

import { defineConfig, readDir } from "soubi";
import type { PluginFileInput } from "soubi";

const here = import.meta.dirname;
const linearMcpUrl = "https://mcp.linear.app/mcp";

const readJson = (relativePath: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(here, relativePath), "utf-8")) as Record<
    string,
    unknown
  >;

const targetFiles = (
  target: "codex" | "cursor",
  generatedPaths: string[]
): PluginFileInput[] =>
  readDir(path.join(here, "upstream", target)).filter(
    ({ path: artifactPath }) => !generatedPaths.includes(artifactPath)
  );

const config = defineConfig({
  harnessDefaults: {
    claude: {
      manifest: {
        ...readJson("upstream/claude/.claude-plugin/plugin.json"),
        version: undefined,
      },
      mcpWrapper: false,
    },
    codex: {
      files: targetFiles("codex", [".codex-plugin/plugin.json", ".mcp.json"]),
      manifest: readJson("upstream/codex/.codex-plugin/plugin.json"),
      mcpWrapper: "mcpServers",
    },
    cursor: {
      files: targetFiles("cursor", [".cursor-plugin/plugin.json", "mcp.json"]),
      manifest: readJson("upstream/cursor/.cursor-plugin/plugin.json"),
      mcpWrapper: false,
    },
  },
  harnesses: ["claude", "codex", "cursor"],
  id: "linear",
  mcpServers: {
    linear: {
      harness: {
        codex: {
          oauth_resource: linearMcpUrl,
          type: "http",
        },
        cursor: {
          transport: "http",
        },
      },
      transport: "http",
      url: linearMcpUrl,
    },
  },
});

export default config;
