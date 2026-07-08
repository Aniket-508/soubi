---
packages:
  "group:soubi": minor
---

## MCP servers, working tools, per-harness overrides, and safe install

Close the remaining ap-sdk gaps across the whole framework:

- **MCP servers** are now a first-class, portable feature. Declare them in
  `plugin.config.ts` (`mcpServers`) or an `mcp.ts` file; they're emitted to
  `.mcp.json` (Claude/Codex) and the `mcp` key of `opencode.json` (OpenCode).
- **Tools actually work.** Tools carry a real `execute` function; Soubi copies
  the module and generates a dependency-light MCP stdio server that runs it, so
  Claude/Codex/OpenCode all get functioning tools instead of a dropped feature.
- **Per-harness overrides** (`harness: { claude: { model }, opencode: { mode,
  temperature }, codex: { event } }`) on commands, subagents, and hooks.
- **Cross-platform + async hook commands** (`{ unix, powershell }`, `async`).
- **Shipped files** via `readText` / `readDir` (executable bit preserved).
- **Non-destructive, idempotent install** with an id-keyed JSON merge and a
  manifest, plus a clean `uninstall`.
- New CLI commands: `uninstall`, `tools`, `port`, `add-harness`, remote install
  sources (`owner/repo`, `github:`, `npm:`), and a runtime `registerHarness`
  registry via `soubi.adapters.ts`.
