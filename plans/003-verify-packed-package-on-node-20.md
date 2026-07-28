# Plan 003: Verify the packed package on the minimum Node version

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- package.json scripts/verify-pack.mts .github/workflows/ci.yml .github/workflows/publish.yml DEVELOPMENT.md` Compare any drift with the "Current state" excerpts below. Also run the following read-only contract check because these package files are deliberately out of implementation scope: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/package.json packages/soubi/tsup.config.ts packages/soubi/bin/soubi.mjs`. Stop if package entry points, supported Node version, or launcher/build behavior materially changed; do not expand this plan to repair them.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none; may run in parallel with Plans 001 and 002
- **Category**: test coverage / release safety
- **Source finding**: F5
- **Planned at**: commit `1c39e9e`, 2026-07-28

## Why this matters

The test suite runs TypeScript source through `tsx`, while users receive a tarball containing `dist`, the JavaScript launcher, export-map metadata, and a runtime dependency on `tsx`. CI currently tests only Node 24 even though the package declares Node 20 support. A missing packed file, broken export, launcher-relative path, or Node 20 incompatibility can therefore pass every source test and fail only after publication.

This plan adds one deterministic smoke test that packs the real package, installs that tarball into an isolated consumer without registry access, imports every documented public subpath, and runs the installed CLI on Node 20. The same gate runs in CI and immediately before release automation.

## Current state

Published files and exports at `packages/soubi/package.json:28-65`:

```json
"bin": {
  "soubi": "./bin/soubi.mjs"
},
"files": [
  "dist",
  "bin",
  "README.md"
],
"exports": {
  ".": {
    "types": "./dist/index.d.ts",
    "import": "./dist/index.js"
  },
  "./runtime": {
    "types": "./dist/runtime/index.d.ts",
    "import": "./dist/runtime/index.js"
  },
  "./core": {
    "types": "./dist/core/index.d.ts",
    "import": "./dist/core/index.js"
  },
  "./compiler": {
    "types": "./dist/compiler/index.d.ts",
    "import": "./dist/compiler/index.js"
  },
  "./adapters": {
    "types": "./dist/adapters.d.ts",
    "import": "./dist/adapters.js"
  }
}
```

The package claims the following runtime floor at `packages/soubi/package.json:83-85`:

```json
"engines": {
  "node": ">=20"
}
```

The launcher at `packages/soubi/bin/soubi.mjs` executes compiled code through the packed `tsx` dependency:

```js
#!/usr/bin/env node
import { register } from "tsx/esm/api";

register();
await import("../dist/cli.js");
```

The package build targets Node 20 in `packages/soubi/tsup.config.ts`, but `.github/workflows/ci.yml` has one job configured with Node 24. The publish workflow also uses Node 24 and currently runs build immediately before `pnpm tegami ci`.

Current development guidance in `DEVELOPMENT.md` asks maintainers to inspect a pack manually; it does not execute the packed artifact.

Relevant pnpm 10 behavior, verified when this plan was written:

- `pnpm pack --pack-destination <dir> --json` creates a package tarball and runs the package's `prepack`, `prepare`, and `postpack` lifecycle as applicable.
- pnpm accepts a local tarball dependency.
- `pnpm install --offline --ignore-scripts` fails instead of reaching the registry when a required package is absent from the local store.

Re-check the current official documentation before changing those command assumptions: [pnpm pack](https://pnpm.io/cli/pack) and [pnpm install](https://pnpm.io/cli/install).

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Packed smoke test | `rtk pnpm verify:pack` | tarball contents, imports, CLI help, and fixture check pass |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `scripts/verify-pack.mts` (create)
- `package.json`
- `.github/workflows/ci.yml`
- `.github/workflows/publish.yml`
- `DEVELOPMENT.md`
- `plans/README.md` (status update only)

**Out of scope**:

- Changing package exports, the launcher implementation, the Node engine range, or bundler target unless the new smoke test first exposes a defect. Stop in that case and open a separate fix.
- Adding a registry publish or network-dependent installation to CI.
- Testing every supported Node release. This plan covers the declared minimum; the existing Node 24 job remains the primary suite.
- Adding a Tegami release entry. These are repository verification changes and do not change the published Soubi package.
- Replacing source-level tests with the smoke test.

## Git workflow

- Branch: `codex/003-verify-packed-package-node-20`
- Use focused conventional commits, for example `test(release): smoke test packed package on node 20`.
- Do not push or open a pull request unless explicitly instructed.

## Steps

### Step 1: Add a deterministic packed-package verifier

Create `scripts/verify-pack.mts`. Use only Node built-ins plus tools already installed by the workspace; do not add a dependency. The script must:

1. Create one temporary working directory with `fs.mkdtemp`, and remove it in a `finally` block.
2. Run pnpm through `execFile`/`spawn` with an argument array, never a shell string:

   ```text
   pnpm --dir packages/soubi pack --pack-destination <temp>/packs --json
   ```

   Parse the JSON result and resolve exactly one generated `.tgz`. Do not infer a filename from the package version.

3. List the tar archive and assert these exact publish surfaces exist: `package/package.json`, `package/bin/soubi.mjs`, `package/README.md`, `package/dist/index.js`, `package/dist/index.d.ts`, and JavaScript plus declaration entry points for `runtime`, `core`, `compiler`, and `adapters`. Also reject `package/src/`, `package/test/`, workspace lockfiles, and absolute or parent-traversing archive names.
4. Create an isolated ESM consumer with a minimal `package.json` whose only dependency is `"soubi": "file:<absolute-tarball-path>"`.
5. Install the consumer with `pnpm install --offline --ignore-scripts --frozen-lockfile=false`. The root `pnpm install --frozen-lockfile` must already have populated the store, including `tsx`; this command must not be allowed to fetch from a registry.
6. Run an ESM probe from the consumer that imports `soubi`, `soubi/runtime`, `soubi/core`, `soubi/compiler`, and `soubi/adapters`. Assert at least one stable documented export from each namespace is present. Import by package name, not by reaching into `node_modules/soubi/dist`.
7. Run the consumer's installed `soubi --help` and require exit 0 plus the command name in stdout.
8. Write the smallest valid `plugin.config.mjs` using only the public package API, then run the installed binary with `check --cwd <fixture> --harness claude`. Require exit 0 and a summary containing `1 built` with no failure.

Print a short label before each phase and include captured stdout/stderr in errors. Never print environment variables or package-manager authentication configuration.

Use `process.execPath` for Node probes. Resolve the pnpm executable portably—prefer `process.env.npm_execpath` when launched by a pnpm script and fall back to `pnpm`—without invoking a shell.

**Verify**: `rtk pnpm exec tsx scripts/verify-pack.mts` → all phases pass locally and the temporary directory is removed.

### Step 2: Expose the verifier as a repository command

Add this root script to `package.json`:

```json
"verify:pack": "tsx scripts/verify-pack.mts"
```

Keep the surrounding scripts sorted in the repository's existing style. Do not attach the verifier to package `prepack`; that would recursively invoke `pnpm pack`.

**Verify**: `rtk pnpm verify:pack` → exit 0 using the packed tarball, not source imports.

### Step 3: Gate CI at the declared minimum Node version

Add a separate job to `.github/workflows/ci.yml` named clearly, such as `package-smoke-node-20`. It should:

- check out the same commit;
- set up pnpm using the workflow's existing action/version convention;
- set up Node 20 with the pnpm cache;
- run `pnpm install --frozen-lockfile`;
- run only `pnpm verify:pack`.

Keep the current Node 24 lint/test/build job intact. A separate job makes it obvious whether a failure belongs to the source suite or minimum-runtime package surface.

**Verify**: `rtk sed -n '1,180p' .github/workflows/ci.yml` → the Node 20 job is independent and contains the offline packed smoke gate.

### Step 4: Gate publication with the same artifact test

In `.github/workflows/publish.yml`, run `pnpm verify:pack` after dependencies are installed and before `pnpm tegami ci`. Keep the existing build unless the workflow proves it is byte-for-byte redundant; avoiding an optimization is safer than changing release sequencing in this plan.

The verifier itself must stay offline for the consumer install. The outer workflow may use the normal network-enabled root install.

**Verify**: `rtk rg -n -C 3 "verify:pack|tegami ci" .github/workflows/publish.yml` → `verify:pack` is ordered before the release command.

### Step 5: Replace the manual pack check with an executable contract

Update the release verification section of `DEVELOPMENT.md` to:

- require `pnpm verify:pack`;
- explain that it checks the tarball contents, all public exports, the launcher, and a minimal CLI build under the installed package;
- retain any complementary manual release-note or version checks;
- identify Node 20 as the CI runtime for this gate.

Do not claim the command publishes or signs anything.

**Verify**: `rtk rg -n "verify:pack|Node 20|tarball" DEVELOPMENT.md` → the executable release gate is discoverable.

### Step 6: Run the repository gates

Run:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm verify:pack
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

Expected: every command exits 0; the canonical check reports `3 built`; the packed smoke test completes without registry access during consumer install.

## Test plan

- `scripts/verify-pack.mts` is the executable integration test. It covers the archive allowlist/denylist, all five public import surfaces, installed `soubi --help`, and an installed minimal Claude check.
- Run it once through `pnpm exec tsx` while developing and once through the final `pnpm verify:pack` script.
- Exercise one forced probe failure locally while authoring the `finally` cleanup, then remove the fault before committing; confirm the temporary directory is absent. Do not leave a production failure flag.
- CI is the Node 20 regression. The existing Node 24 job remains the structural pattern for checkout, pnpm setup, dependency cache, and install.

## Done criteria

- [ ] `rtk pnpm verify:pack` exits 0 and reports all packed phases.
- [ ] The consumer dependency resolves to the generated local `.tgz`.
- [ ] The consumer install command includes `--offline --ignore-scripts`.
- [ ] All public package export subpaths are imported successfully.
- [ ] The installed CLI passes `--help` and a minimal `check`.
- [ ] `.github/workflows/ci.yml` contains an independent Node 20 package-smoke job and retains the existing Node 24 suite.
- [ ] `.github/workflows/publish.yml` runs `verify:pack` before `tegami ci`.
- [ ] `rtk pnpm lint`, `rtk pnpm test`, and `rtk pnpm build` exit 0.
- [ ] `rtk git status --short` lists no files outside this plan's scope.
- [ ] The Plan 003 row in `plans/README.md` is updated.

## STOP conditions

Stop and report if:

- the installed pnpm version does not support `--pack-destination`, JSON pack output, local tarball dependencies, or offline installation as documented;
- the root install cannot make the packed package's declared dependencies available offline without changing repository cache policy;
- the package's exports, launcher, Node engine, or bundler target changed since commit `1c39e9e`;
- the smoke test exposes a real package defect. Record the failing command and propose a separate fix rather than expanding this verification-only plan;
- the CI action versions or workflow permissions require a security-policy decision.

## Maintenance notes

- When a public export is added to `packages/soubi/package.json`, add it to the import matrix and archive assertions in `scripts/verify-pack.mts`.
- Keep the smoke fixture minimal; feature behavior belongs in package tests.
- Run this gate on the minimum supported Node version whenever the engine range changes.
- Do not weaken `--offline` to hide a cache/setup problem. That flag is what proves the consumer phase is hermetic with respect to the registry.
