import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, readDir } from "@soubi/runtime";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * diff-river — a small but non-toy plugin modeled on alp-river's shape:
 * several specialist subagents, a doctrine file (AGENTS.md) re-injected at
 * session start, a file-pattern-gated reviewer, a tool-guard hook, and a skill
 * that ships a reference asset plus a custom frontmatter field.
 *
 * It also exercises the newer surfaces: an MCP server declaration, a custom
 * tool (compiled to a generated MCP server), per-harness overrides on commands
 * and subagents, and arbitrary shipped files via `readDir`.
 *
 * `harnesses` is intentionally omitted so the build targets *every* registered
 * adapter — proving the three implemented adapters build while the four stubs
 * are cleanly excluded with named reasons.
 */
export default defineConfig({
  id: "diff-river",
  description: "A multi-subagent diff-review pipeline that re-injects doctrine after compaction.",
  version: "0.1.0",
  author: "Soubi Examples",
  marketplace: {
    category: "code-review",
    keywords: ["diff", "review", "subagents"],
  },
  // An author-declared MCP server, emitted into each target's MCP config
  // (.mcp.json for Claude/Codex, the `mcp` key of opencode.json for OpenCode).
  mcpServers: {
    github: {
      transport: "http",
      url: "https://api.githubcopilot.com/mcp/",
    },
  },
  // Ship arbitrary extra files (preserving the executable bit) with every
  // target — here, a small helper script.
  files: readDir(path.join(here, "scripts"), { prefix: "scripts" }),
});
