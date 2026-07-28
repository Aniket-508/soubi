# Contributing to Soubi

Thanks for helping build Soubi! This is a pnpm + Turborepo monorepo.

## Setup

```bash
pnpm install
```

The CLI runs from TypeScript source via `tsx`, so you can try changes immediately without a build step:

```bash
pnpm soubi build --cwd examples/diff-river
```

## Project layout

| Path                  | What                                                |
| --------------------- | --------------------------------------------------- |
| `packages/core`       | Zero-dep types, capability map, router, frontmatter |
| `packages/compiler`   | Adapter orchestration + exclusion rules             |
| `packages/runtime`    | `define*` / `file()` authoring helpers              |
| `packages/cli`        | `init` · `build` · `check` · `install` · `dev`      |
| `packages/adapters/*` | One package per harness                             |
| `examples/diff-river` | Canonical example plugin                            |
| `docs`                | Fumadocs documentation site                         |

## Workflow

1. Make your change.
2. Typecheck: `pnpm exec tsc --build packages/cli/tsconfig.json`.
3. Run the eight-harness regression suite: `pnpm test`.
4. Verify the canonical example: `pnpm soubi check --cwd examples/diff-river`.
5. Add a release entry for any user-facing change to a publishable Soubi package with `pnpm tegami` (it writes a markdown file under `.tegami/`; see `.tegami/README.md`).
6. Open a PR.

## Adding a new harness adapter

Two steps — declare capabilities in `packages/core/src/capabilities.ts`, then implement `emit()` in a new `packages/adapters/<id>` package and register it in `packages/cli/src/adapters.ts`. Full guide: [`/docs/extending`](./docs/content/docs/extending.mdx).

## Editing docs

```bash
pnpm docs:dev
```

Docs live in `docs/content/docs/*.mdx`. Sidebar ordering is controlled by `docs/content/docs/meta.json`.

## Conventions

- Keep `packages/core` dependency-free.
- Keep internal workspaces private; `soubi` is the only published package.
- The capability map is the single source of truth — don't special-case inside adapters.
- Every feature × harness pair must resolve to an explicit fallback tier.
