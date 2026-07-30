# Contributing to Soubi

Thanks for helping build Soubi.

Start with [DEVELOPMENT.md](./DEVELOPMENT.md) for local setup, repository structure, verification commands, architecture rules, and release entries.

## Contribution workflow

1. Create a focused change with tests or documentation where appropriate.
2. Run the required verification listed in [DEVELOPMENT.md](./DEVELOPMENT.md#required-verification).
3. Add a Tegami release entry for user-facing changes to the published `soubi` package.
4. Open a pull request that explains the problem, the chosen approach, and any compatibility implications.

## Pull requests

- Keep unrelated changes out of the same pull request.
- Update tests when behavior changes.
- Update the README or documentation when the public workflow changes.
- Call out fallback-tier or native-output changes for each affected harness.
- Never include generated `.soubi-out/`, package tarballs, or local environment files.

## Harness changes

The capability map in `packages/soubi/src/core/capabilities.ts` is the source of truth. Declare support there before implementing emission in an adapter, and cover both native output and fallback behavior with regression tests.

See [Extending Soubi](https://soubi.vercel.app/docs/extending) for the complete adapter workflow.

## Documentation

Documentation lives in `docs/content/docs/*.mdx`, with navigation ordering in `docs/content/docs/meta.json`. Preview changes with `pnpm docs:dev` and verify them with `pnpm docs:build`.
