<div align="center">
  <a href="https://github.com/tarkaworks/soubi">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/public/soubi.svg">
      <img alt="Soubi logo" src="./docs/public/soubi.svg" height="128">
    </picture>
  </a>
  <h1>Soubi</h1>

<a href="https://github.com/tarkaworks"><img alt="Made by Tarka Works" src="https://img.shields.io/badge/MADE%20BY-Tarka%20Works-000000.svg?style=for-the-badge"></a> <a href="https://www.npmjs.com/package/soubi"><img alt="npm version" src="https://img.shields.io/npm/v/soubi.svg?style=for-the-badge&labelColor=000000"></a> <a href="./LICENSE"><img alt="Apache 2.0 license" src="https://img.shields.io/badge/license-Apache%202.0-000000.svg?style=for-the-badge"></a> <a href="https://github.com/tarkaworks/soubi/issues"><img alt="Join the community on GitHub" src="https://img.shields.io/badge/Join%20the%20community-blueviolet.svg?style=for-the-badge&logo=Github&labelColor=000000&logoWidth=20"></a>

</div>

[Soubi](https://github.com/tarkaworks/soubi) is a filesystem-first framework for portable coding-agent plugins. Author one inspectable directory of instructions, skills, commands, agents, hooks, tools, and companion files; Soubi compiles it into the native artifact each supported harness expects.

## The filesystem is the authoring interface

A Soubi plugin can be as small as one `AGENTS.md` file and grows through conventional directories:

```text
my-plugin/
├── AGENTS.md               # Always-on plugin instructions
├── plugin.config.ts        # Optional identity and target configuration
├── skills/                 # Reusable procedures loaded on demand
│   └── review/
│       └── SKILL.md
├── commands/               # User-invoked workflows
│   └── commit.ts
├── agents/                 # Specialist agent definitions
│   └── reviewer.ts
├── hooks/                  # Lifecycle behavior
│   └── pre-tool-use.ts
├── tools.ts                # Executable tools
├── assets/                 # Companion files
└── scripts/                # Supporting programs
```

Read the [documentation](./docs/content/docs/index.mdx) for the full project layout, harness matrix, and guides.

## Quick start

```bash
npx soubi@latest init my-plugin
```

This creates a new `my-plugin` directory, installs its dependencies, and initializes Git when appropriate.

To add Soubi to an existing project, pass its path:

```bash
cd my-project
npx soubi@latest init .
```

Soubi preserves existing project files and scripts. Its commands remain available as `soubi:check`, `soubi:build`, and `soubi:dev`.

> [!NOTE] The `soubi` package contains both the CLI and the authoring API.

### A minimal example

Replace the generated `AGENTS.md` with:

```md
# Plugin instructions

Review every change for correctness, security, and maintainability.
```

Add an optional skill at `skills/review/SKILL.md`:

```md
---
name: review
description: Review a change for correctness and maintainability
---

Inspect the relevant changes and report concrete findings with file references.
```

Then validate and build the plugin:

```bash
npm run check
npm run build
```

Soubi writes ordinary manifests, Markdown, configuration, scripts, and extensions to `.soubi-out/<harness>/`. There is no compatibility runtime between the harness and the generated plugin.

Build only the targets you are testing:

```bash
npx soubi build . --harness claude,codex,opencode
```

That is a portable plugin. Add commands, specialist agents, hooks, MCP servers, executable tools, and companion assets as needed. Follow the [getting-started guide](./docs/content/docs/getting-started.mdx) for a complete walkthrough.

## Supported harnesses

Soubi currently compiles native artifacts for twenty-two coding-agent harnesses:

Claude Code, Codex CLI, Gemini CLI, OpenCode, Cursor Agent CLI, GitHub Copilot CLI, Windsurf, Pi, Hermes Agent, Kiro CLI, Amp, Factory Droid, OMP, Devin CLI, Kimi Code CLI, Qoder CLI, Kilo Code CLI, MastraCode, Grok CLI, Antigravity CLI, Maki, and Herdr.

See [Harness support](./docs/content/docs/harnesses.mdx) for native paths and the feature-by-feature support matrix.

## Community

The Soubi community lives on [GitHub](https://github.com/tarkaworks/soubi), where you can [report bugs, request features, and share ideas](https://github.com/tarkaworks/soubi/issues).

## Contributing

Contributions are welcome. See [DEVELOPMENT.md](./DEVELOPMENT.md) to run the repository locally and [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow.

## Security

Please do not open public issues for security vulnerabilities. Report them privately through [GitHub Security Advisories](https://github.com/tarkaworks/soubi/security/advisories/new).

## License

Soubi is available under the [Apache License 2.0](./LICENSE).
