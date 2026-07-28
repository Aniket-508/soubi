# Plan 002: Keep artifact writes and manifest deletions inside their roots

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/src/core/paths.ts packages/soubi/src/compiler/index.ts packages/soubi/src/path-safety.ts packages/soubi/src/io.ts packages/soubi/src/install.ts packages/soubi/test/path-safety.test.ts packages/soubi/test/install.test.ts packages/soubi/test/harnesses.test.ts docs/content/docs/authoring.mdx docs/content/docs/cli.mdx .tegami/2026-07-28-contain-artifact-paths.md` Plan 001 is expected to have changed `install.ts` and its tests. Confirm its row is `DONE`, preserve its fail-closed readers, and compare all other drift with the excerpts below. Stop on unexplained semantic drift.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: `plans/001-fail-closed-install-state.md`
- **Category**: security
- **Source finding**: F2
- **Planned at**: commit `1c39e9e`, 2026-07-28

## Why this matters

`OutputFile.path` and install-manifest paths currently flow directly into `path.join`, `writeFile`, and `rm`. An absolute path, traversal segment, Windows drive/UNC path, or symlink escaping the selected root can write or delete unrelated files. This plan establishes one portable artifact-path contract, validates every adapter result before it is accepted, and revalidates all paths at the filesystem boundary before any mutation occurs.

This plan intentionally does **not** constrain what executable TypeScript plugin configuration may read. Plugin modules already execute with the user's process privileges, and monorepo authors may intentionally reference shared input files. The security boundary here is the declared build/install output root and the install base used for deletion.

## Current state

- `packages/soubi/src/core/types.ts` declares `OutputFile.path` and `PluginFileInput.path` as unconstrained strings.
- `packages/soubi/src/core/router.ts` copies `config.files[].path` into `AssetFile.relativePath` unchanged.
- `packages/soubi/src/core/emission.ts` concatenates prefixes and asset paths.
- `packages/soubi/src/compiler/index.ts` accepts every emitted path if the adapter itself did not report a failure.
- `packages/soubi/src/io.ts` joins and writes all files concurrently.
- `packages/soubi/src/install.ts` joins target and manifest paths for writes and deletes.
- `packages/soubi/test/harnesses.test.ts` checks only the canonical fixture's paths, not the public/custom-adapter boundary.

Public path shape at `packages/soubi/src/core/types.ts:280-284`:

```ts
export interface OutputFile {
  path: string;
  contents: string | Buffer;
  executable?: boolean;
}
```

Unvalidated plugin-file flow at `packages/soubi/src/core/router.ts:620-628`:

```ts
for (const f of config.files ?? []) {
  out.push({
    contents: Buffer.isBuffer(f.contents)
      ? f.contents
      : Buffer.from(f.contents, "utf-8"),
    executable: f.executable,
    relativePath: f.path,
    sourcePath: f.path,
  });
}
```

Current build writer at `packages/soubi/src/io.ts:6-19`:

```ts
await Promise.all(
  files.map(async (file) => {
    const full = path.join(destDir, file.path);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.contents);
    // ...
  })
);
```

Current uninstall boundary at `packages/soubi/src/install.ts:279-287`:

```ts
const fileRms = target.files.map((rel) =>
  fs.rm(path.join(target.dir, rel), { force: true })
);
const jsonRms = target.json.map((json) =>
  removeJsonKeys(target.dir, json.file, json.container, json.keys)
);
await Promise.all([...fileRms, ...jsonRms]);
```

The target-local failure convention is already present at `packages/soubi/src/compiler/index.ts:59-81`: exceptions during adapter emission become an `unsupported-hard` failure for only that adapter. Keep that isolation behavior.

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Path tests | `rtk pnpm exec tsx --test packages/soubi/test/path-safety.test.ts` | all path tests pass |
| Installer tests | `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` | all installer tests pass |
| Harness tests | `rtk pnpm exec tsx --test packages/soubi/test/harnesses.test.ts` | all harness tests pass |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0 |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `packages/soubi/src/core/paths.ts` (create; pure lexical checks)
- `packages/soubi/src/compiler/index.ts`
- `packages/soubi/src/path-safety.ts` (create; filesystem-aware checks)
- `packages/soubi/src/io.ts`
- `packages/soubi/src/install.ts`
- `packages/soubi/test/path-safety.test.ts` (create)
- `packages/soubi/test/install.test.ts`
- `packages/soubi/test/harnesses.test.ts`
- `docs/content/docs/authoring.mdx`
- `docs/content/docs/cli.mdx`
- `.tegami/2026-07-28-contain-artifact-paths.md` (create)
- `plans/README.md` (status update only)

**Out of scope**:

- Restricting `file()`, `readText`, `readTextFrom`, `readDir`, or other input reads to the plugin root.
- Sandboxing executable plugin modules or remote sources.
- Renaming unsafe identifiers automatically; reject the resulting unsafe output path with a clear message instead.
- Correcting harness install roots; that is Plan 005.
- File/key collision ownership; that is Plan 004.
- Transaction rollback or cross-process locking; that is Plan 006.
- Adding `paths.ts` to `packages/soubi/src/core/index.ts`. Keep this validator internal rather than adding a new public API without a separate decision.

## Git workflow

- Branch: `codex/002-enforce-filesystem-containment`
- Use focused conventional commits, for example `fix(core): contain emitted artifact paths`.
- Do not push or open a pull request unless explicitly instructed.
- Preserve the Plan 001 error semantics when resolving overlap in `install.ts`.

## Steps

### Step 1: Define the portable lexical path contract

Create `packages/soubi/src/core/paths.ts` with internal exported functions that can be imported by sibling source modules without being re-exported publicly:

1. `normalizeArtifactPath(value: string): string`
   - reject the empty string and NUL bytes;
   - reject POSIX absolute paths, Windows drive paths, and UNC paths using both `path.posix` and `path.win32`;
   - treat `/` and `\` as separators for validation;
   - reject empty, `.` and `..` segments;
   - return a normalized portable path joined with `/`.
2. `resolveContainedPath(root: string, value: string): string`
   - call `normalizeArtifactPath`;
   - resolve the normalized segments beneath an absolute `root`;
   - use `path.relative` to prove the result is the root or a descendant;
   - throw an error containing the rejected logical path and root on escape.
3. `isPathInside(root: string, candidate: string): boolean`
   - handle platform case/drive rules through `path.relative`;
   - return false for a different Windows drive or an absolute relative result.

Do not mutate `OutputFile.path` silently at write time. Normalize adapter output once at the compiler boundary so reports, dry-runs, manifests, builds, and installs see the same portable path.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0 with no errors.

### Step 2: Validate every adapter output before compilation succeeds

In `packages/soubi/src/compiler/index.ts`, keep validation inside the existing `try` block immediately after `adapter.emit(plugin)`:

- map each returned file through `normalizeArtifactPath`;
- preserve `contents` and `executable`;
- if any path is invalid, let the existing catch create one target-local failure and exclude only that adapter;
- mention the offending output path in the failure message without including file contents.

Do not add an `artifact` feature kind or alter the capability matrix in this plan. Use the existing generic adapter-failure path so every feature × harness cell remains unchanged.

Add a harness regression using a minimal custom adapter that emits `../escape` and one safe built-in adapter. Assert that only the unsafe adapter is excluded, its files are empty, and the safe adapter still builds.

**Verify**: `rtk pnpm exec tsx --test packages/soubi/test/harnesses.test.ts` → the new isolation regression and all existing harness assertions pass.

### Step 3: Add filesystem-aware containment at mutation boundaries

Create `packages/soubi/src/path-safety.ts` for async checks involving the real filesystem. It should:

- begin with `resolveContainedPath` for lexical containment;
- inspect each existing path component from the selected root through the candidate using `lstat`;
- when a component is a symlink, resolve it with `realpath` and require its target to remain beneath the real selected root;
- allow missing leaf components, because new files are expected;
- reject an existing final-file symlink that resolves outside the root;
- distinguish `ENOENT` from permission or other I/O failures and fail closed on the latter.

Use this helper in `writeFiles` and throughout installer writes/deletes. Validate the **complete set** of paths before starting `Promise.all` or any other mutation.

For install and uninstall:

- require every caller-supplied `target.dir` and manifest-stored `target.dir` to equal the install base or be inside it;
- validate every emitted `file.path`, prior `files[]`, and `json[].file`;
- finish validation before writing, merging, pruning, or deleting anything.

The manifest may continue storing absolute target directories in this plan, but they are no longer trusted merely because they came from the manifest.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 4: Add adversarial path tests

Create `packages/soubi/test/path-safety.test.ts` using `node:test`, `node:assert/strict`, and temporary directories. Cover:

- safe dotted names such as `.cursor/mcp.json` and `.claude-plugin/plugin.json`;
- forward- and backslash-separated nested paths;
- empty, NUL-bearing, `.` and `..` segments;
- POSIX absolute, Windows drive, and UNC paths even when tests run on another platform;
- nested traversal such as `a/../../outside`;
- compiler target isolation for an unsafe custom-adapter output;
- build-writer refusal with an outside sentinel proving no outside file was created or changed;
- uninstall refusal for a crafted manifest target directory outside `base`, with the sentinel and manifest unchanged;
- an in-root symlink and an escaping symlink. If symlink creation returns a platform permission error, skip only those cases with an explicit reason.

Also keep the canonical path loop in `harnesses.test.ts`; it remains useful as a regression for all built-in outputs.

**Verify**:

```bash
rtk pnpm exec tsx --test packages/soubi/test/path-safety.test.ts
rtk pnpm exec tsx --test packages/soubi/test/install.test.ts
rtk pnpm exec tsx --test packages/soubi/test/harnesses.test.ts
```

→ all tests pass and every outside sentinel remains unchanged.

### Step 5: Document the output-path contract

In `docs/content/docs/authoring.mdx`, document that `PluginFileInput.path`, `readDir({prefix})`, component names, and custom adapter `OutputFile.path` must produce relative portable paths without traversal.

In `docs/content/docs/cli.mdx`, state that install manifests are revalidated against the selected `--dest`/global base before uninstall and that invalid entries abort without deletion.

Do not claim input file references are sandboxed.

**Verify**: `rtk rg -n "relative|traversal|selected.*base|manifest" docs/content/docs/authoring.mdx docs/content/docs/cli.mdx` → both contracts are discoverable.

### Step 6: Add the release entry

Create `.tegami/2026-07-28-contain-artifact-paths.md`:

```md
---
packages:
  "soubi": patch
---

## Contain generated and installed paths

Reject unsafe artifact and install-manifest paths before Soubi writes or deletes files, while preserving target-local compiler failures.
```

**Verify**: `rtk sed -n '1,12p' .tegami/2026-07-28-contain-artifact-paths.md` → valid `soubi` patch entry with a heading.

### Step 7: Run all repository gates

**Verify**:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

→ all commands exit 0; the canonical check reports `3 built` and no failures.

## Test plan

- Pure lexical cases live in `path-safety.test.ts` and are platform-independent.
- Real filesystem cases use temporary roots and outside sentinels.
- Compiler validation is tested through the public adapter contract rather than calling only the helper.
- Installer tests prove all validation completes before the first mutation.
- Existing canonical output tests remain unchanged and pass.

## Done criteria

- [ ] One internal portable-path normalizer handles POSIX and Windows syntax.
- [ ] Every adapter result is normalized/validated before `compile` accepts it.
- [ ] Invalid output excludes only its target and produces no files.
- [ ] `writeFiles`, install, reinstall pruning, and uninstall revalidate paths.
- [ ] Manifest target directories cannot escape the selected install base.
- [ ] Escaping symlink components fail closed.
- [ ] Adversarial tests prove no outside sentinel is changed.
- [ ] Input reads remain explicitly outside this plan's sandbox claim.
- [ ] Documentation and the Tegami patch entry are present.
- [ ] Lint, typecheck, tests, canonical check, and build pass.
- [ ] `rtk git diff --name-only` contains only in-scope files.
- [ ] The Plan 002 row in `plans/README.md` is updated.

## STOP conditions

Stop and report back instead of improvising if:

- Plan 001 is not complete or its fail-closed installer behavior would be reverted.
- Existing supported fixtures rely on an artifact path with an empty, `.` or `..` segment.
- Current product documentation explicitly promises install destinations that symlink outside the selected base. That requires a policy decision, not an exception hidden in this plan.
- Target-local compiler failure cannot be preserved without changing `FeatureKind` or the capability map.
- A safe implementation appears to require sandboxing executable plugin code; that is a different security boundary.
- A verification command fails twice after a reasonable correction.

## Maintenance notes

- All future writers and deleters of `OutputFile` or manifest paths must use the same helpers. Review direct uses of `path.join` plus `writeFile`/`rm` carefully.
- Keep the path validator free of external dependencies and do not export it from `soubi/core` without a public-API decision.
- When Plan 004 changes the manifest schema, retain base and per-file revalidation before any ownership operation.
- Reviewers should test on both POSIX and Windows CI when available; the pure Windows-path cases must still run on POSIX.
