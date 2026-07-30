# E2E

End-to-end coverage is owned by fixture packages under `e2e/fixtures/*`. Each fixture exercises the published Soubi workflow through the workspace-linked CLI.

## Local

Run every fixture that exposes a `test:e2e` script:

```bash
pnpm test:e2e
```

Run one fixture directly:

```bash
pnpm exec turbo run test:e2e --filter=soubi-e2e-basic-plugin
```

The basic fixture validates the complete deterministic lifecycle:

1. Check a source plugin for Claude Code, Codex CLI, and OpenCode.
2. Build their native artifact trees into a temporary directory.
3. Execute a source-defined tool through the CLI.
4. Install the three artifacts into an isolated destination.
5. Uninstall them and verify that owned files are removed.

Fixtures must be self-contained, must not require credentials or external services, and must write generated state only to temporary directories.

## Adding coverage

Create a private workspace package under `e2e/fixtures/<name>` with:

- a valid Soubi plugin source;
- a `test:e2e` package script;
- a `soubi: "workspace:*"` dependency;
- deterministic assertions against user-visible CLI behavior and native output.

The root `test:e2e` task discovers fixture scripts through Turborepo. Its dependency graph builds the workspace-linked `soubi` package before running each fixture.
