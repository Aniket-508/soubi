<p align="center">
  <img src="./docs/public/soubi.svg" alt="Soubi logo" height="88" />
</p>

<h1 align="center">Soubi</h1>

<p align="center">
  <strong>Author one agent plugin as a folder of files. Compile it into the native artifacts every coding harness expects.</strong>
</p>

<p align="center">
  <a href="./docs/content/docs/getting-started.mdx">Getting started</a> ·
  <a href="./docs/content/docs/harnesses.mdx">Harnesses</a> ·
  <a href="./ARCHITECTURE.md">Architecture</a> ·
  <a href="./CONTRIBUTING.md">Contributing</a>
</p>

Soubi is a file-based TypeScript framework for agent plugins. Skills, commands, subagents, hooks, MCP servers, custom tools, instructions, and companion files live together in one source tree; Soubi compiles them for Claude Code, Codex, Gemini CLI, OpenCode, Cursor, GitHub Copilot, Windsurf, and Pi.

No runtime wrapper sits between the harness and your plugin. Each adapter emits the files that harness loads natively, while structured diagnostics explain every lossy fallback or unsupported feature.

```text
one plugin folder
        │
        ▼
  Soubi compiler
        │
        ├── Claude Code
        ├── Codex
        ├── Gemini CLI
        ├── OpenCode
        ├── Cursor
        ├── GitHub Copilot
        ├── Windsurf
        └── Pi
```

## Quick start

This repository is a pnpm + Turborepo monorepo. The CLI runs directly from TypeScript source through `tsx`.

```bash
pnpm install

# Compile the canonical example into .soubi-out/<harness>/
pnpm soubi build --cwd examples/diff-river

# Validate every target without writing output
pnpm soubi check --cwd examples/diff-river

# Preview a project-local install
pnpm soubi install --cwd examples/diff-river --dry-run

# Rebuild on save; optionally install each successful build
pnpm soubi dev --cwd examples/diff-river --install
```

Target specific harnesses with `--harness`:

```bash
pnpm soubi build \
  --cwd examples/diff-river \
  --harness claude,codex,gemini
```

## What you author

Everything is optional. Adding a file registers it—there is no central list to keep in sync.

```text
my-plugin/
├── plugin.config.ts          id, version, metadata, harness defaults
├── AGENTS.md                 always-on instructions
├── skills/
│   └── diff-review/
│       ├── SKILL.md          Agent Skill + open frontmatter
│       └── reference.json    skill-adjacent resource
├── commands/
│   └── commit.ts             defineCommand(...)
├── agents/
│   └── pr-reviewer.ts        defineAgent(...) or Markdown
├── hooks/
│   └── pre-tool-use.ts       defineHook(...)
├── tools.ts                  shared executable tool handlers
└── scripts/                  arbitrary pass-through files
```

The smallest plugin is just a config:

```ts
import { defineConfig } from "@soubi/runtime";

export default defineConfig({
  id: "git-helper",
  version: "0.1.0",
  description: "Helpers for reviewing and committing changes.",
});
```

Add an `AGENTS.md`, `SKILL.md`, or typed feature file only when the plugin needs it.

## Harness support

The matrix is backed by the capability map in [`packages/core/src/capabilities.ts`](./packages/core/src/capabilities.ts).

| Feature | Claude | Codex | Gemini | OpenCode | Cursor | Copilot | Windsurf | Pi |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Instructions | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Skills | ✅ | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ |
| Commands | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Subagents | ✅ | ✅ | ✅ | ✅ | — | ✅ | — | — |
| Hooks | ✅ | ✅ | ✅ | ✅¹ | — | ✅ | — | ✅¹ |
| MCP servers | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Custom tools | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Assets | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

¹ OpenCode and Pi hooks are code-generated as TypeScript plugin/extension callbacks because those harnesses do not use declarative hook files.

### Native output at a glance

| Harness | Representative artifacts |
| --- | --- |
| Claude Code | `.claude-plugin/plugin.json`, `CLAUDE.md`, `skills/`, `agents/`, `commands/`, `hooks/hooks.json`, `.mcp.json` |
| Codex | `.codex-plugin/plugin.json`, `AGENTS.md`, `skills/`, TOML `agents/`, `prompts/`, `hooks/hooks.json`, `.mcp.json` |
| Gemini CLI | `gemini-extension.json`, `GEMINI.md`, `skills/`, TOML `commands/`, `agents/`, `hooks/hooks.json` |
| OpenCode | `skills/`, `commands/`, `agents/`, generated `plugin/<id>.ts`, `opencode.json` |
| Cursor | `AGENTS.md`, `.cursor/commands/`, `.cursor/mcp.json` |
| GitHub Copilot | `.github/skills/`, `.github/prompts/`, `.github/agents/`, `.github/copilot/hooks.json`, `.vscode/mcp.json` |
| Windsurf | `AGENTS.md`, `.windsurf/skills/`, `.windsurf/workflows/`, `mcp_config.json` |
| Pi | `package.json` (`pi-package`), `AGENTS.md`, `skills/`, `prompts/`, generated `extension.ts` |

## Explicit fallbacks

Harnesses do not share one capability surface. Soubi makes every mismatch visible with one of four tiers:

| Tier | Result |
| --- | --- |
| `support` | Emit the native representation. |
| `degrade` | Apply a functional fallback and report a warning. |
| `drop` | Omit that feature for that harness and report a warning. |
| `unsupported-hard` | Exclude only that target with a named failure. |

The author can override the default for a skill, agent, hook, tool, or MCP server:

```ts
defineHook({
  event: "PreToolUse",
  handler: { type: "command", command: "./scripts/check.sh" },
  onUnsupported: "fail",
});
```

One harness opting out never blocks the others.

## Files remain first-class

Instructions can stay in Markdown instead of moving into large TypeScript strings:

```ts
import { defineSkill, file } from "@soubi/runtime";

export default defineSkill({
  name: "release-check",
  description: "Verify a release before publishing.",
  instructions: file("./release.md"),
});
```

Unknown frontmatter passes through to targets that tolerate it:

```yaml
---
name: release-check
risk-tier: high
review-rubric: ./checklist.json
---
```

Skill resources, command assets, scripts, and plugin-level files keep their relative paths and executable bits.

## Shared tools and hooks

Write a tool handler once:

```ts
import { defineTools } from "@soubi/runtime";

export default defineTools([
  {
    name: "echo",
    description: "Echo a message.",
    inputSchema: {
      type: "object",
      properties: { message: { type: "string" } },
      required: ["message"],
    },
    execute: ({ message }) => String(message),
  },
]);
```

Soubi emits an MCP stdio server for MCP-capable harnesses, a Pi `registerTool(...)` extension, and OpenCode-compatible glue. Portable `PreToolUse`/`PostToolUse` hooks similarly become native config where available and generated callbacks on code-first harnesses.

## Packages

| Package | Responsibility |
| --- | --- |
| `@soubi/core` | Zero-dependency types, capability map, router, frontmatter, emission helpers |
| `@soubi/compiler` | Adapter orchestration, diagnostics, per-target exclusion |
| `@soubi/runtime` | `define*`, `file()`, and directory authoring helpers |
| `@soubi/cli` | `build`, `check`, `install`, `uninstall`, `dev`, `tools`, `port`, `add-harness` |
| `@soubi/adapter-*` | One native emitter per built-in harness |

Soubi is the file-based successor to [`agent-plugin-sdk`](https://github.com/jnsahaj/agent-plugin-sdk), extended with an open router, pass-through files, author-controlled fallback tiers, codegen for code-first hook systems, and eight production adapters.

## Development

```bash
pnpm test
pnpm exec tsc --build packages/cli/tsconfig.json
pnpm soubi check \
  --cwd examples/diff-river \
  --harness claude,codex,opencode
pnpm docs:build
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the repository workflow and [ARCHITECTURE.md](./ARCHITECTURE.md) for adapter internals.
