# Soubi — repository guide for coding agents

This file orients an agent (or human) working **on the Soubi codebase itself**. (For the _example plugin's_ doctrine, see `examples/diff-river/AGENTS.md`.)

## What this repo is

Soubi compiles one file-based plugin definition into the native artifact each agent harness expects. It's a pnpm + Turborepo monorepo; the CLI runs from TS source via `tsx` (no build step needed to run it).

## Layout

```
packages/
  core/        zero-dependency: types, capability map, file-system router, frontmatter
  compiler/    runs adapters, aggregates warnings/failures, enforces exclusion
  runtime/     define* / file() authoring helpers
  cli/         init · build · check · install · dev
  adapters/    production adapters for claude, codex, gemini, opencode,
               cursor, copilot, windsurf, and pi
examples/
  diff-river/  the canonical example plugin (alp-river-shaped)
docs/          fumadocs (Next.js) documentation site
```

## Golden rules

1. **`packages/core` is zero-dependency.** Do not add runtime deps to it. The frontmatter parser is hand-rolled on purpose.
2. **The capability map is the single source of truth.** Teach Soubi about a harness change by editing `packages/core/src/capabilities.ts`, not by special-casing inside an adapter.
3. **Every feature × harness pair must resolve to a tier** (`support` / `degrade` / `drop` / `unsupported-hard`). Never silently emit a hollow artifact.
4. **One harness opting out never blocks the rest.** Only `unsupported-hard` failures exclude a target, and only that target.
5. **Only `soubi` is public.** Keep internal workspaces private and expose user-facing APIs through `soubi` package subpaths.

## Common commands

```bash
pnpm install
pnpm exec tsc --build packages/cli/tsconfig.json   # typecheck all TS packages
pnpm test                                           # exercise all eight harnesses
pnpm soubi build --cwd examples/diff-river          # build the example
pnpm soubi check --cwd examples/diff-river          # report all problems
pnpm docs:dev                                        # run the docs site
```

## Adding a harness adapter

See `docs/content/docs/extending.mdx` (or the rendered `/docs/extending`). It's two steps: declare capabilities in core, then implement `emit()` in a new `packages/adapters/<id>` package and register it in `packages/cli/src/adapters.ts`.

## Before you finish

- `pnpm exec tsc --build packages/cli/tsconfig.json` must pass.
- `pnpm test` must pass.
- `pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` should report `3 built` with no failures.
- Add a release entry for any change to a publishable Soubi package by running `pnpm tegami` (writes a markdown file under `.tegami/`). See `.tegami/README.md` for the format.
