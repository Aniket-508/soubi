<div align="center">
  <img src="./docs/public/soubi.svg" alt="Soubi logo" height="112" />
  <h1>Soubi</h1>
  <p><strong>Build one agent plugin directory. Ship native artifacts to twenty-two coding-agent harnesses.</strong></p>
  <p>
    <a href="https://www.npmjs.com/package/soubi"><img alt="npm version" src="https://img.shields.io/npm/v/soubi.svg?style=for-the-badge&labelColor=000000"></a>
    <a href="https://github.com/tarkaworks/soubi"><img alt="GitHub repository" src="https://img.shields.io/badge/GitHub-tarkaworks%2Fsoubi-000000.svg?style=for-the-badge&logo=github"></a>
  </p>
</div>

Soubi is a filesystem-first compiler for portable coding-agent plugins. Keep instructions, skills, commands, agents, hooks, MCP servers, executable tools, and companion files together in one project; Soubi converts them into the native layout each target harness expects.

There is no compatibility runtime between the harness and your plugin. The generated files are ordinary manifests, Markdown, configuration, scripts, and extensions that you can inspect before installing.

## Why Soubi

- **One authoring model:** start with a config and an `AGENTS.md`, then add capabilities as folders when you need them.
- **Native output:** every harness receives the files and configuration it loads directly.
- **Honest portability:** every feature and harness pair resolves to an explicit support or fallback tier.
- **Safe installation:** dry runs, ownership tracking, conflict detection, atomic writes, and recovery protect existing project files.

## Quick start

```bash
npx soubi@latest init my-plugin
cd my-plugin
npm run check
npm run build
```

The initializer creates the plugin, installs its dependencies, and initializes Git when appropriate. `npm run check` validates every target without writing output; `npm run build` writes the native artifacts to:

```text
.soubi-out/
├── claude/
├── codex/
├── gemini/
├── opencode/
└── ...18 more targets
```

Add Soubi to an existing project without replacing its files or scripts:

```bash
cd my-project
npx soubi@latest init .
```

Soubi always adds `soubi:build`, `soubi:check`, and `soubi:dev`. Existing `build`, `check`, and `dev` scripts remain untouched.

> [!NOTE] The CLI and authoring API ship together in the single `soubi` package.

## The plugin is a directory

Files in conventional locations are discovered automatically:

```text
my-plugin/
├── plugin.config.ts
├── AGENTS.md
├── skills/
│   └── review/
│       ├── SKILL.md
│       └── checklist.json
├── commands/
│   └── commit.ts
├── agents/
│   └── reviewer.ts
├── hooks/
│   └── pre-tool-use.ts
├── tools.ts
├── assets/
└── scripts/
```

The only required source file is `plugin.config.ts`:

```ts
import { defineConfig } from "soubi";

export default defineConfig({
  id: "my-plugin",
  description: "A portable agent plugin.",
  version: "0.1.0",
});
```

Add a reusable skill by creating `skills/review/SKILL.md`:

```md
---
name: review
description: Review a change for correctness and maintainability
---

Inspect the relevant changes and report concrete findings with file references.
```

That is enough to build a native skill for every compatible harness. See [Authoring plugins](./docs/content/docs/authoring.mdx) for commands, agents, hooks, MCP servers, tools, assets, and per-harness overrides.

## Build, inspect, and install

| Command | Purpose |
| --- | --- |
| `soubi init` | Create a plugin or add Soubi to an existing project. |
| `soubi check` | Validate every target without writing output. |
| `soubi build` | Compile native files into `.soubi-out/<harness>/`. |
| `soubi install` | Merge artifacts into local or global harness directories. |
| `soubi uninstall` | Remove only unchanged content owned by the plugin. |
| `soubi dev` | Rebuild, and optionally live-install, when source files change. |
| `soubi tools` | List or locally execute the plugin's custom tools. |
| `soubi port` | Convert an existing Claude Code plugin into a Soubi project. |

Build only the targets you are actively testing:

```bash
npx soubi build . --harness claude,codex,opencode
```

Preview installation before touching the selected project:

```bash
npx soubi install . --dry-run
```

Soubi refuses to overwrite unowned or user-modified content. Shared JSON configuration is merged by key, root instructions use managed blocks, and an interrupted install can be recovered on the next manifest-facing command.

## Twenty-two native targets

|             |                  |                    |
| ----------- | ---------------- | ------------------ |
| Claude Code | Codex CLI        | Gemini CLI         |
| OpenCode    | Cursor Agent CLI | GitHub Copilot CLI |
| Windsurf    | Pi               | Hermes Agent       |
| Kiro CLI    | Amp              | Factory Droid      |
| OMP         | Devin CLI        | Kimi Code CLI      |
| Qoder CLI   | Kilo Code CLI    | MastraCode         |
| Grok CLI    | Antigravity CLI  | Maki               |
| Herdr       |                  |                    |

See [Harness support](./docs/content/docs/harnesses.mdx) for native paths and the feature-by-feature support matrix.

## Native output, explicit fallbacks

When a portable capability cannot map cleanly, the compiler reports the exact result:

| Tier               | Result                                                  |
| ------------------ | ------------------------------------------------------- |
| `support`          | Emit the native representation.                         |
| `degrade`          | Apply a functional fallback and report a warning.       |
| `drop`             | Omit the feature for that harness and report a warning. |
| `unsupported-hard` | Exclude only that target with a named failure.          |

One target opting out never prevents the others from building. Authors can promote a load-bearing capability to a hard failure with `onUnsupported: "fail"`.

## One package, explicit entry points

| Import | Purpose |
| --- | --- |
| `soubi` | `define*`, `file()`, directory helpers, and the CLI |
| `soubi/runtime` | Explicit authoring-runtime entry point |
| `soubi/core` | Portable types, capability data, routing, and emission helpers |
| `soubi/compiler` | Programmatic compilation and diagnostics |
| `soubi/adapters` | The twenty-two built-in harness adapters |

## Documentation

- [Getting started](./docs/content/docs/getting-started.mdx)
- [Folder conventions](./docs/content/docs/folder-conventions.mdx)
- [Authoring plugins](./docs/content/docs/authoring.mdx)
- [Harness support](./docs/content/docs/harnesses.mdx)
- [CLI reference](./docs/content/docs/cli.mdx)
- [Architecture](./docs/content/docs/architecture.mdx)

## Contributing

See [DEVELOPMENT.md](./DEVELOPMENT.md) for local setup and verification, then read [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow.

Use [GitHub Issues](https://github.com/tarkaworks/soubi/issues) for bugs and feature requests.
