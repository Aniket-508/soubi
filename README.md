<div align="center">
  <a href="https://soubi.vercel.app">
    <img alt="Soubi logo" src="./docs/app/icon.svg" height="128">
  </a>
  <h1>Soubi</h1>

<p>
  <a href="https://github.com/tarkaworks/soubi/actions/workflows/ci.yml"><img alt="CI status" src="https://shieldcn.dev/github/ci/tarkaworks/soubi.svg?workflow=ci.yml&amp;branch=main&amp;size=xs&amp;variant=outline&amp;mode=light"></a>
  <a href="https://www.npmjs.com/package/soubi"><img alt="npm version" src="https://shieldcn.dev/npm/soubi.svg?variant=outline&amp;size=xs&amp;mode=light"></a>
  <a href="https://github.com/tarkaworks/soubi/stargazers"><img alt="GitHub stars" src="https://shieldcn.dev/github/stars/tarkaworks/soubi.svg?variant=outline&amp;size=xs&amp;mode=light"></a>
  <a href="./LICENSE"><img alt="Apache 2.0 license" src="https://shieldcn.dev/badge/license-Apache_2.0.svg?size=xs&amp;variant=outline&amp;mode=light"></a>
</p>
<p>
  <a href="https://github.com/tarkaworks"><img alt="Made by TarkaWorks" src="https://shieldcn.dev/badge/Made_by-TarkaWorks-000000.svg?size=xs"></a>
  <a href="https://x.com/tarkaworks"><img alt="Follow TarkaWorks on Twitter" src="https://shieldcn.dev/x/follow/tarkaworks.svg?size=xs&amp;variant=branded"></a>
  <a href="https://github.com/tarkaworks/soubi/issues"><img alt="Join the community on GitHub" src="https://shieldcn.dev/badge/Join_the_community-GitHub.svg?logo=github&variant=branded&size=xs"></a>
</p>

</div>

[Soubi](https://soubi.vercel.app) is a filesystem-first framework for portable coding-agent plugins. Author one inspectable directory of instructions, skills, commands, agents, hooks, tools, and companion files; Soubi compiles it into the native artifact each supported harness expects.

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

Read the [documentation](https://soubi.vercel.app/docs) for the full project layout, harness matrix, and guides.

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

That is a portable plugin. Add commands, specialist agents, hooks, MCP servers, executable tools, and companion assets as needed. Follow the [quickstart](https://soubi.vercel.app/docs/quickstart) for a complete walkthrough.

## Real-world ports

Soubi includes attributed ports of existing agent plugins so you can inspect one source package beside the native artifacts it produces:

- [Matt Pocock's Skills for Real Engineers](./examples/mattpocock-skills) — exact Claude marketplace parity plus compilation coverage for 19 additional support-tier harnesses
- [Linear](./examples/linear-marketplace) — one MCP source reproduced exactly across the official Claude Code, Codex, and Cursor plugins
- [Ory Lumen](./examples/lumen-semantic-search) — a semantic-search plugin reproduced for Claude Code and Cursor
- [Shopify Dev MCP](./examples/shopify-dev-mcp) — Shopify's MCP plugin reproduced for Claude Code and Cursor

## Supported harnesses

Soubi currently compiles native artifacts for twenty-two coding-agent harnesses:

| Harness | Target | Native output |
| --- | --- | --- |
| [Claude Code](https://soubi.vercel.app/docs/adapters/claude) | `claude` | Plugin manifest, skills, agents, commands, hooks, and MCP |
| [Codex CLI](https://soubi.vercel.app/docs/adapters/codex) | `codex` | Plugin metadata, Agent Skills, TOML agents, prompts, and hooks |
| [Gemini CLI](https://soubi.vercel.app/docs/adapters/gemini) | `gemini` | Gemini extension with commands, agents, hooks, and MCP servers |
| [OpenCode](https://soubi.vercel.app/docs/adapters/opencode) | `opencode` | Native Markdown surfaces and a generated TypeScript plugin |
| [Cursor](https://soubi.vercel.app/docs/adapters/cursor) | `cursor` | Marketplace manifest, rules, skills, commands, subagents, hooks, and MCP |
| [GitHub Copilot](https://soubi.vercel.app/docs/adapters/copilot) | `copilot` | Skills, prompts, custom agents, hooks, and VS Code MCP config |
| [Windsurf](https://soubi.vercel.app/docs/adapters/windsurf) | `windsurf` | AGENTS.md, Agent Skills, workflows, and global MCP config |
| [Pi](https://soubi.vercel.app/docs/adapters/pi) | `pi` | Pi package with prompt templates and a generated extension |
| [Hermes Agent](https://soubi.vercel.app/docs/adapters/hermes) | `hermes` | Python plugin with bundled skills, commands, hooks, and tools |
| [Kiro CLI](https://soubi.vercel.app/docs/adapters/kiro) | `kiro` | Steering, skills, prompts, agents, v1 hooks, and MCP settings |
| [Amp](https://soubi.vercel.app/docs/adapters/amp) | `amp` | Agent Skills and a generated Amp TypeScript plugin |
| [Factory Droid](https://soubi.vercel.app/docs/adapters/droid) | `droid` | Factory plugin bundle with skills, commands, droids, and hooks |
| [OMP](https://soubi.vercel.app/docs/adapters/omp) | `omp` | OMP package with prompts, skills, tools, and lifecycle callbacks |
| [Devin CLI](https://soubi.vercel.app/docs/adapters/devin) | `devin` | Devin plugin with agents, skills, hooks, and MCP |
| [Kimi Code CLI](https://soubi.vercel.app/docs/adapters/kimi) | `kimi` | Plugin manifest containing commands, hooks, MCP, and skill instructions |
| [Qoder CLI](https://soubi.vercel.app/docs/adapters/qoder) | `qoder` | Project instructions, skills, commands, agents, hooks, and MCP |
| [Kilo Code CLI](https://soubi.vercel.app/docs/adapters/kilo) | `kilo` | Kilo-native paths backed by its OpenCode-compatible plugin contract |
| [MastraCode](https://soubi.vercel.app/docs/adapters/mastracode) | `mastracode` | Project skills, commands, hooks, MCP, and specialist-agent fallbacks |
| [Grok CLI](https://soubi.vercel.app/docs/adapters/grok) | `grok` | Grok plugin with skills, agents, hooks, and MCP |
| [Antigravity CLI](https://soubi.vercel.app/docs/adapters/antigravity) | `antigravity` | Plugin rules, skills, hooks, MCP, and workspace agents |
| [Maki](https://soubi.vercel.app/docs/adapters/maki) | `maki` | Generated Lua plugin and native Maki MCP configuration |
| [Herdr](https://soubi.vercel.app/docs/adapters/herdr) | `herdr` | Multiplexer actions for readable plugin content with explicit runtime drops |

See [Harness support](https://soubi.vercel.app/docs/compatibility) for native paths and the feature-by-feature support matrix.

## Community

The Soubi community lives on [GitHub](https://github.com/tarkaworks/soubi), where you can [report bugs, request features, and share ideas](https://github.com/tarkaworks/soubi/issues).

## Contributing

Contributions are welcome. See [DEVELOPMENT.md](./DEVELOPMENT.md) to run the repository locally and [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow. By participating, you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Security

Please do not open public issues for security vulnerabilities. Follow [SECURITY.md](./SECURITY.md) and report them privately through GitHub Security Advisories.

## License

Soubi is available under the [Apache License 2.0](./LICENSE).
