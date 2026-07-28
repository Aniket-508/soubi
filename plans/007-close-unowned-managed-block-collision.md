# Plan 007: Fail closed on unowned current-plugin managed blocks

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving on. Touch only the files listed as in scope. If a STOP condition occurs, stop and report. Do not update `plans/README.md`; the reviewer maintains the index.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: Plans 001, 002, and the current Plan 004 implementation
- **Category**: correctness / data integrity
- **Source finding**: Plan 004 review closeout
- **Planned at**: integration commit `c342314`, 2026-07-28

## Why this matters

Plan 004 correctly separates a managed block's provenance from the provenance of its containing file. One collision case remains: when a destination already contains one complete, valid marker pair for the installing plugin, but the manifest has no ownership record and the emitted block differs, the installer currently replaces that block and records it as plugin-owned.

That violates Plan 004's fail-closed rule for differing preexisting content. The missing manifest may have been deleted or may never have described the block; Soubi cannot prove that it owns those bytes and must not overwrite them.

## Current state

In `packages/soubi/src/install.ts`, the no-prior-owner managed branch parses the current block, calls `spliceManagedBlock`, schedules the replacement, and only then classifies the new origin:

```ts
const replaced = spliceManagedBlock(
  raw?.toString() ?? "",
  pluginId,
  managedContents
);
if (raw?.toString() !== replaced.contents) {
  writes.push({ file: full, contents: replaced.contents });
}
artifacts.push({
  blockHash: sha256(managedContents),
  fileOrigin:
    managedFileOrigins[0] ?? (raw === null ? "plugin" : "preexisting"),
  insertedLeadingNewline: replaced.insertedLeadingNewline,
  kind: "managed-block",
  origin:
    parsed && sha256(parsed.block) === sha256(managedContents)
      ? "preexisting"
      : "plugin",
  path: rel,
});
```

An equal unowned block is correctly preserved with `origin: "preexisting"`. A differing unowned block must instead become a preflight conflict.

## Scope

**In scope**:

- `packages/soubi/src/install.ts`
- `packages/soubi/test/install-ownership.test.ts`

**Out of scope**:

- Changing marker syntax or `managedInstructions` output.
- Recovering or replacing unowned content.
- Changing behavior for a block already owned by this plugin; an unchanged owned block may still be replaced on reinstall when the emission changes.
- Changing malformed-marker handling, file provenance, JSON ownership, path containment, or transaction behavior.
- Editing documentation or release entries; Plan 004 already covers the user-facing policy and patch release.

## Steps

### Step 1: Reject a differing unowned current-plugin block

In the managed-output branch of `planTarget`, after parsing the current destination and before scheduling a write:

- when there is no prior managed artifact for this target;
- and `parseManagedBlock` found the current plugin's complete valid block;
- and its complete block hash differs from the new emitted block;

add a stable preflight conflict for that harness/path and do not schedule a write or ownership record for it.

Retain the existing behavior for:

- no current block: append/create and record the new block as plugin-origin;
- an identical unowned current block: leave bytes untouched and record both block and containing file as preexisting;
- an owned, unchanged current block with a changed emission: replace only that block while retaining its recorded origins;
- malformed, duplicated, nested, reversed, incomplete, or edited owned markers: fail closed as before.

The conflict must participate in the existing all-target aggregation so a later differing block leaves earlier writable targets and the manifest unchanged.

### Step 2: Add focused regressions

Extend `packages/soubi/test/install-ownership.test.ts` with assertions that:

1. A file containing a valid `managedInstructions("one", "old")` block, with no manifest, rejects installation of `managedInstructions("one", "new")`.
2. The destination bytes remain exactly unchanged and no manifest ownership for plugin `one` is written.
3. Put that conflict in the last target of a two-target install and assert the earlier absent target remains absent, proving preflight is global.
4. Keep the existing identical-preexisting block test passing.

Do not weaken assertions to substring checks where exact byte equality is available.

### Step 3: Verify and commit

Run:

```bash
rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm lint
rtk pnpm test
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
rtk git diff --check
```

Expected: all commands exit 0 and the canonical check reports `3 built`. Commit with a focused conventional commit such as:

```text
fix(install): reject unowned managed block replacement
```

## Done criteria

- [ ] A differing valid current-plugin block with no ownership record aborts before every mutation.
- [ ] Equal unowned and changed owned managed-block behavior remains intact.
- [ ] Focused, full, typecheck, lint, canonical, and build gates pass.
- [ ] Only the two in-scope files changed.

## STOP conditions

Stop if implementing this requires changing marker syntax, claiming unowned bytes, weakening Plan 001/002 validation, or adding rollback machinery reserved for Plan 006.
