# Developing Soubi

This guide covers local setup, repository structure, common commands, verification, and releases.

## Prerequisites

- Node.js 20 or newer
- pnpm 10.28.2

## Setup

```bash
git clone https://github.com/tarkaworks/soubi.git
cd soubi
pnpm install
```

The repository CLI runs directly from TypeScript source through `tsx`, so a separate build is not required for local CLI work:

```bash
pnpm soubi check --cwd examples/diff-river
```

Run the documentation site locally with:

```bash
pnpm docs:dev
```

## Repository layout

```text
packages/
  core/        portable types, capability map, router, and frontmatter
  compiler/    adapter orchestration, diagnostics, and exclusions
  runtime/     authoring helpers
  cli/         public package, CLI, initializer, and bundled entry points
  adapters/    one internal workspace per built-in harness
examples/
  diff-river/  canonical cross-harness plugin
docs/          documentation and landing site
tests/         initializer and eight-harness regression tests
```

Only `soubi` is published. The core, compiler, runtime, and adapter workspaces remain private implementation boundaries and are bundled into the public package.

## Common commands

```bash
pnpm soubi build --cwd examples/diff-river
pnpm soubi check --cwd examples/diff-river
pnpm soubi install --cwd examples/diff-river --dry-run
pnpm --filter soubi build
pnpm docs:build
```

## Required verification

Before finishing a change, run:

```bash
pnpm lint
pnpm exec tsc --build packages/cli/tsconfig.json
pnpm test
pnpm soubi check \
  --cwd examples/diff-river \
  --harness claude,codex,opencode
pnpm build
```

The harness check should report `3 built` with no failures. Warnings are expected because the canonical example intentionally exercises documented fallback behavior.

Pull requests and pushes to `main` run the same checks through separate CI and typecheck workflows in `.github/workflows/`.

For public package changes, also inspect the packed artifact:

```bash
pnpm --dir packages/cli pack
```

Confirm that the tarball contains `bin/`, bundled `dist/` entry points, declarations, and the package README, with no public dependency on an internal workspace.

## Architecture rules

1. Keep `packages/core` free of runtime dependencies.
2. Treat `packages/core/src/capabilities.ts` as the source of truth for harness support.
3. Resolve every feature and harness pair to `support`, `degrade`, `drop`, or `unsupported-hard`.
4. Exclude only the target that encounters an `unsupported-hard` failure.
5. Keep internal workspaces private and expose public APIs through `soubi` subpaths.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the compiler pipeline and adapter contract.

## Adding a harness

```bash
pnpm soubi add-harness myharness --name "My Harness"
```

Then:

1. Add the harness ID and capability data in `packages/core`.
2. Implement its emitter in `packages/adapters/myharness`.
3. Register the adapter and install directory in `packages/cli/src/adapters.ts`.
4. Add regression coverage for its native output and fallback behavior.

The full walkthrough lives in [Extending Soubi](./docs/content/docs/extending.mdx).

## Release entries

Any user-facing change to the published `soubi` package needs a Tegami entry:

```bash
pnpm tegami
```

Pending entries live in `.tegami/`. The publish workflow builds the repository, versions `soubi`, publishes it to npm, and creates the corresponding GitHub release.
