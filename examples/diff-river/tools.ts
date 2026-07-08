import { execFileSync } from "node:child_process";

import { defineTools } from "@soubi/runtime";

/**
 * A shared custom tool with a real `execute` function.
 *
 * Soubi copies this module and generates an MCP stdio server that imports it,
 * so `execute` runs unchanged on every MCP-capable harness (Claude, Codex,
 * OpenCode via its `mcp` key). The function uses only Node built-ins so the
 * generated server runs standalone under `tsx`.
 */
export default defineTools([
  {
    name: "diff-stats",
    description: "Compute additions/deletions/files-changed for the current diff.",
    inputSchema: {
      type: "object",
      properties: {
        base: { type: "string", description: "Base ref to diff against." },
      },
    },
    execute(args) {
      const base = typeof args.base === "string" && args.base ? args.base : "HEAD";
      try {
        const out = execFileSync("git", ["diff", "--shortstat", base], {
          encoding: "utf8",
        });
        return out.trim() || "No changes.";
      } catch (err) {
        return `Unable to compute diff stats: ${(err as Error).message}`;
      }
    },
  },
]);
