<div align="center">
  <a href="https://github.com/tarkaworks/soubi">
    <img alt="Soubi logo" src="./docs/app/icon.svg" height="128">
  </a>
  <h1>Soubi</h1>

<a href="https://github.com/tarkaworks"><img alt="Made by Tarka Works" src="https://img.shields.io/badge/MADE%20BY-Tarka%20Works-6B7280.svg?style=for-the-badge&labelColor=000000"></a> <a href="https://www.npmjs.com/package/soubi"><img alt="npm version" src="https://img.shields.io/npm/v/soubi.svg?style=for-the-badge&labelColor=000000&color=CB3837&logo=npm&logoColor=white"></a> <a href="./LICENSE"><img alt="Apache 2.0 license" src="https://img.shields.io/badge/license-Apache%202.0-3DA639.svg?style=for-the-badge&labelColor=000000"></a> <a href="https://github.com/tarkaworks/soubi/issues"><img alt="Join the community on GitHub" src="https://img.shields.io/badge/Join%20the%20community-blueviolet.svg?style=for-the-badge&logo=Github&labelColor=000000&logoWidth=20"></a>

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

That is a portable plugin. Add commands, specialist agents, hooks, MCP servers, executable tools, and companion assets as needed. Follow the [quickstart](./docs/content/docs/quickstart.mdx) for a complete walkthrough.

## Supported harnesses

Soubi currently compiles native artifacts for twenty-two coding-agent harnesses:

| Harness | Target | Native output |
| --- | --- | --- |
| [Claude Code](./docs/content/docs/adapters/claude.mdx) | `claude` | Plugin manifest, skills, agents, commands, hooks, and MCP |
| [Codex CLI](./docs/content/docs/adapters/codex.mdx) | `codex` | Plugin metadata, Agent Skills, TOML agents, prompts, and hooks |
| [Gemini CLI](./docs/content/docs/adapters/gemini.mdx) | `gemini` | Gemini extension with commands, agents, hooks, and MCP servers |
| [OpenCode](./docs/content/docs/adapters/opencode.mdx) | `opencode` | Native Markdown surfaces and a generated TypeScript plugin |
| [Cursor](./docs/content/docs/adapters/cursor.mdx) | `cursor` | Project instructions, commands, MCP, and generated tools |
| [GitHub Copilot](./docs/content/docs/adapters/copilot.mdx) | `copilot` | Skills, prompts, custom agents, hooks, and VS Code MCP config |
| [Windsurf](./docs/content/docs/adapters/windsurf.mdx) | `windsurf` | AGENTS.md, Agent Skills, workflows, and global MCP config |
| [Pi](./docs/content/docs/adapters/pi.mdx) | `pi` | Pi package with prompt templates and a generated extension |
| [Hermes Agent](./docs/content/docs/adapters/hermes.mdx) | `hermes` | Python plugin with bundled skills, commands, hooks, and tools |
| [Kiro CLI](./docs/content/docs/adapters/kiro.mdx) | `kiro` | Steering, skills, prompts, agents, v1 hooks, and MCP settings |
| [Amp](./docs/content/docs/adapters/amp.mdx) | `amp` | Agent Skills and a generated Amp TypeScript plugin |
| [Factory Droid](./docs/content/docs/adapters/droid.mdx) | `droid` | Factory plugin bundle with skills, commands, droids, and hooks |
| [OMP](./docs/content/docs/adapters/omp.mdx) | `omp` | OMP package with prompts, skills, tools, and lifecycle callbacks |
| [Devin CLI](./docs/content/docs/adapters/devin.mdx) | `devin` | Devin plugin with agents, skills, hooks, and MCP |
| [Kimi Code CLI](./docs/content/docs/adapters/kimi.mdx) | `kimi` | Plugin manifest containing commands, hooks, MCP, and skill instructions |
| [Qoder CLI](./docs/content/docs/adapters/qoder.mdx) | `qoder` | Project instructions, skills, commands, agents, hooks, and MCP |
| [Kilo Code CLI](./docs/content/docs/adapters/kilo.mdx) | `kilo` | Kilo-native paths backed by its OpenCode-compatible plugin contract |
| [MastraCode](./docs/content/docs/adapters/mastracode.mdx) | `mastracode` | Project skills, commands, hooks, MCP, and specialist-agent fallbacks |
| [Grok CLI](./docs/content/docs/adapters/grok.mdx) | `grok` | Grok plugin with skills, agents, hooks, and MCP |
| [Antigravity CLI](./docs/content/docs/adapters/antigravity.mdx) | `antigravity` | Plugin rules, skills, hooks, MCP, and workspace agents |
| [Maki](./docs/content/docs/adapters/maki.mdx) | `maki` | Generated Lua plugin and native Maki MCP configuration |
| [Herdr](./docs/content/docs/adapters/herdr.mdx) | `herdr` | Multiplexer actions for readable plugin content with explicit runtime drops |

See [Harness support](./docs/content/docs/compatibility.mdx) for native paths and the feature-by-feature support matrix.

## Community

The Soubi community lives on [GitHub](https://github.com/tarkaworks/soubi), where you can [report bugs, request features, and share ideas](https://github.com/tarkaworks/soubi/issues).

## Contributing

Contributions are welcome. See [DEVELOPMENT.md](./DEVELOPMENT.md) to run the repository locally and [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow. By participating, you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Security

Please do not open public issues for security vulnerabilities. Follow [SECURITY.md](./SECURITY.md) and report them privately through GitHub Security Advisories.

## License

Soubi is available under the [Apache License 2.0](./LICENSE).
