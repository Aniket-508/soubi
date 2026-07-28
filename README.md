<div align="center">
  <img src="./docs/public/soubi.svg" alt="Soubi logo" height="112" />
  <h1>Soubi</h1>
  <p><strong>The filesystem-first framework for portable agent plugins.</strong></p>
  <p>
    <a href="https://www.npmjs.com/package/soubi"><img alt="npm version" src="https://img.shields.io/npm/v/soubi.svg?style=for-the-badge&labelColor=000000"></a>
    <a href="https://github.com/tarkaworks/soubi"><img alt="GitHub repository" src="https://img.shields.io/badge/GitHub-tarkaworks%2Fsoubi-000000.svg?style=for-the-badge&logo=github"></a>
  </p>
</div>

Soubi turns one file-based plugin into the native artifacts used by twenty-two coding-agent harnesses: Claude Code, Codex, Gemini CLI, OpenCode, Cursor, GitHub Copilot, Windsurf, Pi, Hermes Agent, Kiro CLI, Amp, Factory Droid, OMP, Devin CLI, Kimi Code CLI, Qoder CLI, Kilo Code CLI, MastraCode, Grok CLI, Antigravity CLI, Maki, and Herdr.

Skills, commands, subagents, hooks, MCP servers, tools, instructions, and companion files stay together in a conventional project tree. Each harness receives files it can load directly—there is no runtime wrapper between the harness and your plugin.

## The filesystem is the authoring interface

A typical Soubi plugin looks like this:

```text
my-plugin/
├── plugin.config.ts          # Plugin identity and harness defaults
├── AGENTS.md                 # Always-on instructions
├── skills/
│   └── review/
│       ├── SKILL.md          # A reusable skill
│       └── checklist.json    # Skill-adjacent asset
├── commands/
│   └── commit.ts             # A typed command
├── agents/
│   └── reviewer.ts           # A subagent
├── hooks/
│   └── pre-tool-use.ts       # A lifecycle hook
├── tools.ts                  # Executable tools
└── scripts/                  # Pass-through files
```

Files in conventional locations are discovered automatically. See [Authoring plugins](./docs/content/docs/authoring.mdx) for the complete layout.

## Quick start

```bash
npx soubi@latest init my-plugin
cd my-plugin
npm run build
```

This creates a new plugin, installs its dependencies, initializes Git when appropriate, and compiles native output into `.soubi-out/<harness>/`.

To add Soubi to an existing project:

```bash
cd my-project
npx soubi@latest init .
```

Existing files and scripts are preserved. Soubi adds namespaced `soubi:build`, `soubi:check`, and `soubi:dev` scripts so it can coexist with the project’s current workflow.

> [!NOTE] The CLI and authoring API ship together in the single `soubi` package.

### A minimal plugin

The generated `plugin.config.ts` contains the plugin identity:

```ts
import { defineConfig } from "soubi";

export default defineConfig({
  id: "my-plugin",
  description: "A portable agent plugin.",
  version: "0.1.0",
});
```

Add a skill at `skills/review/SKILL.md`:

```md
---
name: review
description: Review a change for correctness and maintainability
---

Inspect the relevant changes and report concrete findings with file references.
```

Then use the generated scripts:

```bash
npm run check   # Validate every harness without writing output
npm run build   # Write .soubi-out/<harness>/
npm run dev     # Rebuild when source files change
```

That is a working cross-harness plugin. Add commands, agents, hooks, MCP servers, tools, and assets only when the plugin needs them.

## Native output, explicit fallbacks

Soubi emits each harness’s native manifests, instruction files, skills, commands, hooks, MCP configuration, and extension code. When a portable feature cannot map cleanly, the compiler reports one explicit outcome:

| Tier               | Result                                                  |
| ------------------ | ------------------------------------------------------- |
| `support`          | Emit the native representation.                         |
| `degrade`          | Apply a functional fallback and report a warning.       |
| `drop`             | Omit the feature for that harness and report a warning. |
| `unsupported-hard` | Exclude only that target with a named failure.          |

One target opting out never prevents the others from building. See [Harness support](./docs/content/docs/harnesses.mdx) and [Fallback tiers](./docs/content/docs/fallback-tiers.mdx) for details.

## One package

Install `soubi` once. The common authoring API lives at the package root, with advanced APIs available through explicit subpaths:

| Import | Purpose |
| --- | --- |
| `soubi` | `define*`, `file()`, directory helpers, and the CLI |
| `soubi/runtime` | Explicit authoring-runtime entry point |
| `soubi/core` | Portable types, capability data, routing, and emission helpers |
| `soubi/compiler` | Programmatic compilation and diagnostics |
| `soubi/adapters` | The twenty-two built-in harness adapters |

## Documentation

- [Getting started](./docs/content/docs/getting-started.mdx)
- [Authoring plugins](./docs/content/docs/authoring.mdx)
- [CLI reference](./docs/content/docs/cli.mdx)
- [Architecture](./docs/content/docs/architecture.mdx)

## Contributing

Contributions are welcome. See [DEVELOPMENT.md](./DEVELOPMENT.md) to set up the repository and run the verification suite, then read [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow.

Use [GitHub Issues](https://github.com/tarkaworks/soubi/issues) for bugs and feature requests.
