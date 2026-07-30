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
  soubi/       the only package
    src/
      core/      portable types, capability map, router, and frontmatter
      compiler/  adapter orchestration, diagnostics, and exclusions
      runtime/   authoring helpers
      adapters/  one source folder per built-in harness
      *.ts       CLI, initializer, and public entry points
    test/        package-level initializer, install, and harness regressions
examples/
  diff-river/  canonical cross-harness plugin
docs/          documentation and landing site
```

`packages/soubi` is the only package. Production code lives under the single `src/` root; its tests live in the sibling `test/` folder.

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
pnpm exec tsc --build packages/soubi/tsconfig.json
pnpm test
pnpm verify:pack
pnpm soubi check \
  --cwd examples/diff-river \
  --harness claude,codex,opencode
pnpm build
```

The harness check should report `3 built` with no failures. Warnings are expected because the canonical example intentionally exercises documented fallback behavior. `pnpm verify:pack` packs the real package, validates the tarball contents, imports all five public export surfaces, checks the installed launcher, and runs a minimal installed CLI build from an offline consumer.

Pull requests and pushes to `main` run the Node 24 lint, test, and build checks, plus an independent Node 20 packed-package smoke test, through the workflows in `.github/workflows/`.

Keep `pnpm verify:pack` alongside the complementary source-level checks above for public package changes.

## Architecture rules

1. Keep `packages/soubi/src/core` free of runtime dependencies.
2. Treat `packages/soubi/src/core/capabilities.ts` as the source of truth for harness support.
3. Resolve every feature and harness pair to `support`, `degrade`, `drop`, or `unsupported-hard`.
4. Exclude only the target that encounters an `unsupported-hard` failure.
5. Keep internal boundaries inside `packages/soubi` and expose public APIs through `soubi` subpaths.

See the [architecture documentation](https://soubi.vercel.app/docs/architecture) for the compiler pipeline and adapter contract.

## Adding a harness

```bash
pnpm soubi add-harness myharness --name "My Harness"
```

Then:

1. Add the harness ID and capability data in `packages/soubi/src/core`.
2. Implement its emitter in `packages/soubi/src/adapters/myharness`.
3. Register the adapter and install directory in `packages/soubi/src/adapters.ts`.
4. Add regression coverage for its native output and fallback behavior.

The full walkthrough lives in [Extending Soubi](https://soubi.vercel.app/docs/extending).

## Release entries

Any user-facing change to the published `soubi` package needs a Tegami entry:

```bash
pnpm tegami
```

Pending entries live in `.tegami/`. The publish workflow builds the repository, versions `soubi`, publishes it to npm, and creates the corresponding GitHub release.
