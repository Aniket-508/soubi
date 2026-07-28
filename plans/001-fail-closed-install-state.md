# Plan 001: Fail closed on malformed install state

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/src/install.ts packages/soubi/test/install.test.ts docs/content/docs/cli.mdx docs/content/docs/mcp-and-tools.mdx .tegami/2026-07-28-fail-closed-install-state.md` If an in-scope file changed since this plan was written, compare the "Current state" excerpts with the live code. Stop if the behavior described here has already changed or the excerpts no longer identify the same paths.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none
- **Category**: bug
- **Source finding**: F1
- **Planned at**: commit `1c39e9e`, 2026-07-28

## Why this matters

The installer currently treats every read or parse error as if a file did not exist. A single malformed harness settings file can therefore be replaced with only Soubi's generated content, while a malformed ownership manifest can be replaced with an empty one and orphan every prior install. This plan makes absence the only recoverable read condition: malformed, unreadable, or schema-invalid state must abort before any destination or manifest is mutated.

## Current state

- `packages/soubi/src/install.ts` owns the manifest and shared-JSON read/write behavior.
- `packages/soubi/test/install.test.ts` is the only installer test and currently covers one successful Amp/Kiro/Droid merge-and-uninstall path.
- `docs/content/docs/cli.mdx` promises a non-destructive install and exact uninstall.
- `packages/soubi/src/init.ts` contains the repository's existing fail-closed JSON-read pattern. Match its use of `ENOENT`, path-bearing messages, and `cause`.

Current manifest behavior at `packages/soubi/src/install.ts:37-48`:

```ts
const readManifest = async (base: string): Promise<Manifest> => {
  const file = path.join(base, MANIFEST_REL);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const parsed = JSON.parse(raw) as Manifest;
    if (parsed?.plugins) {
      return parsed;
    }
  } catch {
    void 0;
  }
  return { plugins: {}, version: 1 };
};
```

Current shared-config behavior at `packages/soubi/src/install.ts:86-104`:

```ts
let target: Record<string, unknown> = {};
try {
  target = JSON.parse(await fs.readFile(full, "utf-8"));
} catch {
  target = {};
}
// ...
await fs.writeFile(full, `${JSON.stringify(target, null, 2)}\n`);
```

Existing error-handling exemplar at `packages/soubi/src/init.ts:86-105`:

```ts
try {
  return JSON.parse(await fs.readFile(filePath, "utf-8")) as Record<
    string,
    unknown
  >;
} catch (error) {
  const { code } = error as NodeJS.ErrnoException;
  if (code === "ENOENT") {
    return {};
  }
  throw new Error(`cannot read ${filePath}: ${(error as Error).message}`, {
    cause: error,
  });
}
```

Repository constraints that apply:

- Do not add a validation dependency. Soubi has one runtime dependency and its existing validation is handwritten.
- Preserve manifest version `1` in this plan. Plan 004 owns the later ownership schema change.
- Preserve the successful merge/uninstall behavior asserted by the existing installer test.
- Use Node's built-in test runner and temporary directories, matching `packages/soubi/test/install.test.ts`.

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Targeted tests | `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` | all installer tests pass |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0, no errors |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | summary says `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `packages/soubi/src/install.ts`
- `packages/soubi/test/install.test.ts`
- `docs/content/docs/cli.mdx`
- `docs/content/docs/mcp-and-tools.mdx`
- `.tegami/2026-07-28-fail-closed-install-state.md` (create)
- `plans/README.md` (status update only)

**Out of scope**:

- Output-path containment or symlink handling; that is Plan 002.
- Harness install-directory mapping; that is Plan 005.
- Cross-plugin collision and ownership semantics; that is Plan 004.
- Transaction journals, rollback, atomic multi-file installation, or process locking; that is Plan 006.
- Changing the manifest version or silently repairing malformed user files.

## Git workflow

- Branch: `codex/001-fail-closed-install-state`
- Use focused conventional commits, for example `fix(install): reject malformed install state`.
- Do not push or open a pull request unless the operator explicitly requests it.
- Do not mix formatter-only changes or unrelated cleanup into the commit.

## Steps

### Step 1: Add strict internal JSON and manifest readers

In `packages/soubi/src/install.ts`, add small internal guards:

- `isRecord(value)` returns true only for non-null, non-array objects.
- A path-aware JSON object reader distinguishes:
  - `ENOENT`: return the caller-provided absent value.
  - invalid JSON, permission errors, directories, or other I/O errors: throw a new `Error` that includes the path and preserves `cause`.
  - valid JSON whose root is not an object: throw a schema error.
- A manifest validator accepts only version `1` and validates the complete structure used by uninstall before returning it:
  - `plugins` is a record.
  - every plugin entry has a `targets` array.
  - every target has string `harness` and `dir`, string-array `files`, and a `json` array.
  - every JSON ownership entry has string `file` and `container` plus a string-array `keys`.

Do not use `as Manifest` until after the guard has validated the full shape. `readManifest` may return an empty manifest only when the manifest file itself is absent.

Use the same strict object reader in `mergeJson`. Validate both the emitted JSON and the existing file, and require the selected merge container to be a plain object when present. An absent destination still starts as `{}`.

Use it in `removeJsonKeys` as well: an absent destination remains a no-op, but malformed/unreadable data must throw rather than silently return.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0 with no TypeScript errors.

### Step 2: Add byte-preservation regression tests

Extend `packages/soubi/test/install.test.ts`, following its existing `mkdtemp`/`try`/`finally` structure. Add cases that prove:

1. Invalid JSON in `.soubi/manifest.json` makes `installPlugin`, `uninstallPlugin`, and `listInstalled` reject; the manifest bytes do not change.
2. A syntactically valid manifest with an unsupported version or malformed target/ownership fields rejects before mutation.
3. Invalid JSON in each representative mergeable destination (Amp is sufficient for the shared helper) makes install reject and leaves the file byte-for-byte unchanged.
4. A non-object JSON root and a non-object merge container reject unchanged.
5. Uninstall encountering malformed shared JSON rejects without removing the plugin entry from the manifest.
6. A genuinely missing manifest still initializes on first install, and a genuinely missing shared config still installs normally.

Use `assert.rejects` with stable message fragments that include the affected path, but do not assert an entire engine-specific parse error string.

**Verify**: `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` → all old and new installer tests pass; no temporary directories remain.

### Step 3: Document the fail-closed contract

Update the install and uninstall sections of `docs/content/docs/cli.mdx`, plus the install-time merge paragraph in `docs/content/docs/mcp-and-tools.mdx`, to state:

- missing config is created;
- malformed or unreadable existing config aborts without being rewritten;
- Soubi never attempts to auto-repair user JSON.

Keep the wording user-facing. Do not describe internal guard functions or promise transaction rollback, which belongs to a later plan.

**Verify**: `rtk rg -n "malformed|unreadable|auto-repair" docs/content/docs/cli.mdx docs/content/docs/mcp-and-tools.mdx` → the contract is present in both relevant documentation areas.

### Step 4: Add the release entry

Create `.tegami/2026-07-28-fail-closed-install-state.md`:

```md
---
packages:
  "soubi": patch
---

## Protect existing install configuration

Abort installs and uninstalls on malformed or unreadable ownership and shared JSON files instead of treating them as empty and overwriting user state.
```

**Verify**: `rtk sed -n '1,12p' .tegami/2026-07-28-fail-closed-install-state.md` → the package is `soubi`, the bump is `patch`, and the body has a heading.

### Step 5: Run the repository gates

Run every required verification command after all changes.

**Verify**:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

→ every command exits 0; the harness check reports `3 built` with no failures. Warnings from the canonical fallback fixture are expected.

## Test plan

- Extend `packages/soubi/test/install.test.ts`; do not create a second test harness for this localized behavior.
- Cover malformed JSON, wrong JSON shape, wrong manifest schema/version, permission/read errors where portable, ENOENT, and byte preservation.
- Keep the current successful Amp/Kiro/Droid merge test unchanged as the happy path.
- Verification: `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` → all installer tests pass.

## Done criteria

- [ ] Only `ENOENT` is treated as absent install state.
- [ ] Manifest version and every deletion-bearing field are validated before use.
- [ ] Malformed/unreadable manifest or shared JSON rejects before any write.
- [ ] Regression tests prove affected files remain byte-for-byte unchanged.
- [ ] Existing successful merge/uninstall behavior still passes.
- [ ] User-facing docs state the fail-closed behavior.
- [ ] `.tegami/2026-07-28-fail-closed-install-state.md` exists.
- [ ] Lint, package typecheck, full tests, canonical check, and full build pass.
- [ ] `rtk git diff --name-only` lists only the in-scope files.
- [ ] The Plan 001 row in `plans/README.md` is updated.

## STOP conditions

Stop and report back instead of improvising if:

- Plan 004 has already changed the manifest away from version `1`; this plan must be reconciled with that schema rather than reintroducing version `1`.
- Existing tests or documentation establish that malformed JSON is intentionally replaced or auto-repaired.
- Correct handling requires a new runtime validation dependency.
- A parse/read error can occur only after another destination has already been mutated; that is transaction work for Plan 006, not a reason to broaden this plan.
- A verification command fails twice after a reasonable correction.

## Maintenance notes

- Any future manifest version needs its own complete validator and explicit migration path; never accept a version merely because `plugins` is truthy.
- Keep error messages path-bearing but avoid echoing file contents, which may include sensitive MCP environment values.
- Reviewers should scrutinize catch blocks: a new broad catch in the installer must not collapse parse, schema, or permission failures into absence.
- Plan 004 will replace key-only ownership with stronger metadata; preserve these fail-closed readers when doing that migration.
