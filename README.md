# Soubi

**Author an agent-harness plugin once, as a folder of files; compile it to the
native, installable artifact each coding-agent harness expects.**

Soubi is "Next.js for agent plugins": file-based conventions, an
optional-as-you-grow folder structure, a dev/watch mode, and a compiler that
knows each harness's quirks. It targets Claude Code, Codex CLI, Gemini CLI,
OpenCode, Cursor, GitHub Copilot, and Pi.

It is the spiritual successor to [`agent-plugin-sdk`](https://github.com/jal-co/agent-plugin-sdk)
and closes that tool's documented gaps as first-class design goals — see
[ARCHITECTURE.md](./ARCHITECTURE.md).

---

## Quick start

```bash
pnpm install

# build the bundled example plugin to .soubi-out/<harness>/
pnpm soubi build --cwd examples/diff-river

# report every problem across every target at once (no files written)
pnpm soubi check --cwd examples/diff-river

# install into local harness dirs (preview with --dry-run)
pnpm soubi install --cwd examples/diff-river --dry-run

# watch + rebuild on save (the "feels like a framework" loop)
pnpm soubi dev --cwd examples/diff-river --install
```

`--harness claude,codex,opencode` restricts any command to specific targets.

---

## The folder convention

Everything is optional; add files as the plugin grows. Nothing needs manual
wiring — dropping a file on disk registers it.

```
my-plugin/
  plugin.config.ts        # id, description, marketplace metadata, harness defaults
  AGENTS.md               # top-level instructions (read by convention)
  skills/
    diff-review/
      SKILL.md            # picked up automatically; YAML frontmatter passes through
      reference.json      # asset — copied to harnesses that support skill-adjacent files
  commands/
    commit.ts             # default export = defineCommand(...)
  agents/
    pr-reviewer.ts        # defineAgent(...)  (or pr-reviewer.md, harness-style)
  hooks/
    pre-tool-use.ts       # default export = defineHook(...)
  tools.ts                # defineTools([...]) — shared, harness-agnostic glue
```

### File-based instructions (not just inline strings)

Both work, and the convention needs zero wiring:

```ts
// explicit file helper
defineSkill({ instructions: file("./prompts/diff-review.md") })
```

```
skills/diff-review/SKILL.md   ← just exists on disk → auto-registered
```

### Open / custom frontmatter

Unknown frontmatter fields are **passed through** to every target that tolerates
them (escape hatch for harness-specific or newly-added fields):

```yaml
---
name: diff-review
risk-tier: high          # not in any fixed schema — Soubi forwards it anyway
review-rubric: ./reference.json
---
```

### Assets / pass-through files

Any non-`SKILL.md` file in a skill folder (or under `assets/`, or listed in
`plugin.config.ts`) is shipped alongside instructions to harnesses that support
skill-adjacent resources.

---

## What gets emitted (the example)

`examples/diff-river` is an alp-river-style plugin: a doctrine `AGENTS.md`
re-injected at session start, three file-pattern-gated specialist subagents, a
component-level subagent hook, a tool-guard hook, a prompt-type hook, a skill
with a custom frontmatter field + asset, and a shared tool.

Building it produces, per harness:

- **Claude Code** — full plugin: `.claude-plugin/plugin.json`, `AGENTS.md`,
  `skills/*/SKILL.md` (+ assets), `agents/*.md`, `commands/*.md`,
  `hooks/hooks.json`. The subagent `Stop` hook auto-converts to `SubagentStop`;
  file-pattern gates and the prompt hook **degrade** into instructions; the tool
  **drops** (needs MCP).
- **Codex CLI** — `AGENTS.md` (skills + subagents **flattened** in), command
  prompts, and a `hooks.toml` with only the **command** handlers (prompt
  handlers fold into guidance, since Codex skips them).
- **OpenCode** — skills/agents/commands as files **plus a codegen'd
  `plugin/<id>.ts`** turning portable hooks into `tool.execute.before/after` +
  `event` functions, and codegen'd `tool/*.ts`.
- **Gemini / Cursor / Copilot / Pi** — currently stub adapters: cleanly
  **excluded** with a named reason (their capability maps are already defined in
  core, so promoting them to full adapters is purely additive).

---

## Packages

| Package | Role |
| --- | --- |
| `@soubi/core` | zero-dep types, capability map, file-system router, frontmatter |
| `@soubi/compiler` | runs adapters, aggregates warnings/failures, enforces exclusion |
| `@soubi/runtime` | `define*` / `file()` authoring helpers |
| `@soubi/adapter-claude` · `-codex` · `-opencode` | fully-implemented adapters |
| `@soubi/adapter-gemini` · `-cursor` · `-copilot` · `-pi` | capability-mapped stubs |
| `@soubi/cli` | `build` · `check` · `install` · `dev` |

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the fallback-tier model and how to
add a new harness adapter.

---

## Development

```bash
pnpm install
pnpm exec tsc --build packages/cli/tsconfig.json   # typecheck everything
pnpm soubi build --cwd examples/diff-river
```

The CLI runs directly from TypeScript source via `tsx`; no build step is needed
to try it.
