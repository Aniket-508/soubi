# Plan 004: Preserve user and cross-plugin ownership during install

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/src/install.ts packages/soubi/src/install-ownership.ts packages/soubi/src/core/emission.ts packages/soubi/src/index.ts packages/soubi/test/install.test.ts packages/soubi/test/install-ownership.test.ts docs/content/docs/cli.mdx docs/content/docs/mcp-and-tools.mdx .tegami/2026-07-28-preserve-install-ownership.md` Plans 001 and 002 are expected to have changed `install.ts` and installer tests. Confirm both rows are `DONE`, preserve their fail-closed parsing and containment checks, then compare all other drift with the excerpts below. Stop on unexplained semantic drift.

## Status

- **Priority**: P1
- **Effort**: L
- **Risk**: HIGH
- **Depends on**: `plans/001-fail-closed-install-state.md`, `plans/002-enforce-filesystem-containment.md`
- **Category**: data integrity
- **Source finding**: F4
- **Planned at**: commit `1c39e9e`, 2026-07-28
- **Reconciled at**: integration commit `c65e1a9`, 2026-07-28 — clarified that plugin-scoped instruction artifacts remain ordinary collision-checked files; managed-block merging applies only to complete marked outputs.

## Why this matters

The installer calls every non-JSON output "owned" after overwriting any file at that path. Shared JSON keys are also overwritten unconditionally. This can destroy a user's existing `AGENTS.md`, replace a hand-authored MCP entry with the same ID, or let one Soubi plugin silently replace another. Uninstall then deletes the recorded file or key even if the user edited it after installation or another plugin still relies on the same value.

Soubi already emits managed HTML markers around instruction blocks. This plan turns those markers into an actual merge boundary, adds hash-based ownership metadata for files and JSON values, detects conflicts before mutation, and preserves content that predated Soubi or changed afterward. The manifest stores hashes and provenance, never copies of configuration values or secrets.

## Current state

Plain files are overwritten without reading the destination at `packages/soubi/src/install.ts:60-73`:

```ts
const writePlain = async (
  dir: string,
  rel: string,
  file: OutputFile
): Promise<void> => {
  const full = path.join(dir, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, file.contents);
  if (file.executable) {
    await fs.chmod(full, 0o755).catch(() => {
      void 0;
    });
  }
};
```

Shared JSON prefers generated values over existing values at `packages/soubi/src/install.ts:96-103`:

```ts
const existing = (target[container] as Record<string, unknown>) ?? {};
target[container] = { ...existing, ...ourContainer };

await fs.mkdir(path.dirname(full), { recursive: true });
await fs.writeFile(full, `${JSON.stringify(target, null, 2)}\n`);
```

The version-1 manifest records paths and key names, but no content identity:

```ts
interface OwnedJson {
  file: string;
  container: string;
  keys: string[];
}

interface InstalledTarget {
  harness: HarnessId;
  dir: string;
  files: string[];
  json: OwnedJson[];
}

interface Manifest {
  version: 1;
  plugins: Record<string, { targets: InstalledTarget[] }>;
}
```

Uninstall deletes everything in that record without comparing current content or other plugin records:

```ts
const fileRms = target.files.map((rel) =>
  fs.rm(path.join(target.dir, rel), { force: true })
);
const jsonRms = target.json.map((json) =>
  removeJsonKeys(target.dir, json.file, json.container, json.keys)
);
```

Instruction output already has a stable boundary at `packages/soubi/src/core/emission.ts:158-168`:

```ts
export const managedInstructions = function managedInstructions(
  pluginId: string,
  instructions: string
): string {
  return [
    `<!-- soubi:${pluginId} START (managed — edit the plugin source, not this file) -->`,
    instructions.trim(),
    `<!-- soubi:${pluginId} END -->`,
    "",
  ].join("\n");
};
```

The CLI documentation currently promises that install is non-destructive, leaves files it does not own alone, and that uninstall removes exactly what install wrote. The implementation does not yet uphold those statements for collisions or post-install edits.

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Ownership tests | `rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts` | all ownership cases pass |
| Existing installer tests | `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` | all installer regressions pass |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0 |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `packages/soubi/src/install-ownership.ts` (create; pure hashing, manifest, collision, and managed-block helpers)
- `packages/soubi/src/install.ts`
- `packages/soubi/src/core/emission.ts`
- `packages/soubi/src/index.ts`
- `packages/soubi/test/install-ownership.test.ts` (create)
- `packages/soubi/test/install.test.ts`
- `docs/content/docs/cli.mdx`
- `docs/content/docs/mcp-and-tools.mdx`
- `.tegami/2026-07-28-preserve-install-ownership.md` (create)
- `plans/README.md` (status update only)

**Out of scope**:

- Correcting Cursor, Copilot, and Windsurf destination roots; Plan 005 does so after this collision policy is available.
- Rollback after an unexpected write failure, crash recovery, atomic multi-file commit, or cross-process locking; those are Plan 006.
- Storing original file contents, JSON values, or secrets in the manifest.
- Merging arbitrary plain text. Only a complete Soubi managed-instruction block has a safe text merge boundary; other plain-file collisions fail.
- Automatically choosing one plugin's differing value over another.
- Following or writing outside the install base; retain Plan 002's checks.

## Git workflow

- Branch: `codex/004-preserve-install-ownership`
- Use focused conventional commits, for example `fix(install): preserve user and shared plugin content`.
- Do not push or open a pull request unless explicitly instructed.
- Keep the manifest-schema commit and its tests together.

## Required manifest model

Implement manifest version `2`. Keep the exact version-1 validator from Plan 001 so old manifests can be promoted safely in memory.

A version-2 plugin entry contains target records in either format:

```ts
type InstalledTargetV2 = LegacyTargetV1 | OwnedTargetV2;

interface LegacyTargetV1 {
  format: "legacy-v1";
  harness: HarnessId;
  dir: string;
  files: string[];
  json: Array<{ file: string; container: string; keys: string[] }>;
}

interface OwnedTargetV2 {
  format: "owned-v2";
  harness: HarnessId;
  dir: string;
  artifacts: OwnedArtifact[];
  json: OwnedJsonContainer[];
}

type Origin = "plugin" | "preexisting";

type OwnedArtifact =
  | {
      kind: "file";
      path: string;
      contentHash: string;
      executable: boolean;
      origin: Origin;
    }
  | {
      kind: "managed-block";
      path: string;
      blockHash: string;
      insertedLeadingNewline: boolean;
      fileOrigin: Origin;
      origin: Origin;
    };

interface OwnedJsonValue {
  key: string;
  valueHash: string;
  origin: Origin;
}

interface OwnedJsonContainer {
  file: string;
  container: string;
  fileOrigin: Origin;
  values: OwnedJsonValue[];
  topLevel: OwnedJsonValue[];
}
```

The top-level shape is:

```ts
interface ManifestV2 {
  version: 2;
  plugins: Record<string, { targets: InstalledTargetV2[] }>;
}
```

Rules:

- Reading a valid version-1 manifest converts every target to `format: "legacy-v1"` in memory. Writing after a successful touched-target migration persists version 2; untouched legacy targets remain represented exactly and are not silently claimed.
- A touched legacy target may become `owned-v2` only when every recorded file and JSON key is emitted again and its current value exactly matches the new emission. Any missing, stale, or differing entry stops the reinstall before mutation and tells the user which harness/path must be resolved.
- Uninstall refuses the entire plugin operation if any of its targets is still `legacy-v1`, with an actionable message to reinstall the same recorded harnesses using the current Soubi before uninstalling.
- Validators must reject unknown versions, formats, kinds, hashes, origins, or malformed nested fields. A SHA-256 value is exactly 64 lowercase hexadecimal characters.

Do not reinterpret legacy ownership as safe merely because a path exists.

## Ownership rules

Use SHA-256 from `node:crypto`. Hash plain-file bytes exactly. For JSON values, hash a canonical JSON representation with recursively sorted object keys, preserved array order, and standard JSON primitive serialization. Reject any non-JSON value rather than coercing it. Hash the complete rendered managed block, including both markers.

For every path/key, scan all other version-2 plugin records at the same contained absolute target before deciding:

| Existing state | Install decision | Recorded origin |
| --- | --- | --- |
| absent | create it | `plugin` |
| equal, owned by another plugin | share without replacing | inherit the other owner's origin |
| equal, no Soubi owner | leave bytes/value untouched | `preexisting` |
| differs, no prior ownership by this plugin | conflict; abort all preflight | none |
| differs from this plugin's prior recorded hash | user-modified conflict; abort | retain old manifest |
| equals this plugin's prior hash and emission changed | replace with new emission | retain prior origin |

Two plain-file owners must also agree on the `executable` intent. Do not chmod a preexisting identical file. Do not record ownership when a conflict occurs. If existing owner records for the same logical item disagree on hash, origin, or executable intent, treat the manifest as inconsistent and fail closed before mutation.

For a managed block, `origin` is the provenance of the marked block and `fileOrigin` is the provenance of its containing file. A block newly inserted by Soubi has `origin: "plugin"` even when its containing file is preexisting. An identical, already-present block with no ownership record has `origin: "preexisting"` and must survive uninstall. A valid current-plugin block that differs from the new emission and has no ownership record is a collision: abort before mutation rather than replacing or claiming it. Managed owners sharing a containing file must agree on `fileOrigin`; their individual block origins may differ.

For mergeable JSON, `values` owns entries inside the named id-keyed container. `topLevel` records generated non-container properties such as `$schema` using the same hash/origin shape, and `fileOrigin` records whether the JSON file itself predated Soubi. Preserve a differing preexisting top-level metadata value rather than treating advisory metadata as an install conflict; never overwrite it or claim it. Newly added or identical top-level values follow the normal plugin/preexisting/shared origin rules.

On uninstall:

- remove a plain file or JSON key only when no other plugin still owns the same hash, its origin is `plugin`, and the current content still matches;
- preserve preexisting, shared, or subsequently modified content and report it in the uninstall summary;
- remove the uninstalling plugin's manifest entry even for preserved content, because Soubi no longer claims it;
- never rewrite an unrelated JSON key or unrelated managed-text bytes.

Delete a mergeable JSON file only when its propagated `fileOrigin` is `plugin`, no other plugin owns content in it, and removing unchanged owned container/top-level properties leaves no unrelated value. Otherwise preserve the file, including a preexisting empty object or schema-only document.

## Steps

### Step 1: Implement pure ownership and managed-block helpers

Create `packages/soubi/src/install-ownership.ts` with:

- byte and canonical-JSON SHA-256 helpers;
- full version-1 and version-2 manifest validators/types;
- promotion of validated version 1 to the version-2 in-memory union;
- functions that find other owners by contained absolute target, artifact path, JSON file/container/key, and expected hash;
- collision-decision helpers implementing the table above;
- a parser/splicer for the exact `managedInstructions` marker pair.

Refactor `packages/soubi/src/core/emission.ts` just enough to export pure marker construction used by both `managedInstructions` and the installer. Keep `managedInstructions` output byte-for-byte compatible.

Managed-block parsing must:

- recognize a block only when the emitted output consists of exactly one complete marker pair for the current `pluginId`;
- reject duplicate, nested, reversed, or unterminated markers for that plugin;
- preserve every byte outside the selected block on replace/remove;
- record whether install inserted one leading newline so uninstall can remove only that separator;
- permit other plugin IDs' well-formed blocks in the same file.

Do not put filesystem mutation in this module. Pure helpers should take parsed state and return explicit decisions suitable for table-driven tests.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 2: Preflight the complete install before mutation

Refactor `installPlugin` into a read/preflight phase followed by the existing mutation phase:

1. Read and validate the manifest using Plan 001 semantics.
2. Validate every path using Plan 002 before reading collision candidates.
3. Parse all emitted mergeable JSON strictly.
4. Read every existing destination once and compute the desired operation plus the complete new `OwnedTargetV2`.
5. Inspect other plugin records for shared ownership and differing intent.
6. Collect all conflicts across targets. If any exist, throw one error listing stable `harness: relative/path` locations and reasons; perform no writes, removals, chmods, pruning, or manifest updates.

For plain files, use managed-block merging only when the complete emitted contents match the current plugin's exact marker format. All other existing different content is a conflict. Instruction-derived, plugin-scoped artifacts such as Factory Droid/Hermes instruction skills and frontmatter-bearing skill, command, or agent files are ordinary plain files under this rule: they are not shared text destinations and must not be rewritten to add managed markers.

For mergeable JSON:

- continue adding non-container metadata such as `$schema` only when absent; record newly added or identical metadata in `topLevel`, but leave differing existing metadata untouched and unclaimed;
- compare and own values at `container/key` granularity;
- never overwrite a differing existing value;
- preserve original formatting if every generated value is already present and no other change is needed;
- when a write is needed, retain unrelated keys and top-level metadata.

On reinstall, treat stale entries as uninstall candidates under the same hash/origin/other-owner rules; do not blindly prune them.

Plan 006 will add rollback for unexpected filesystem failures. This plan must still guarantee that predictable conflicts and malformed state are discovered before the first mutation.

**Verify**: `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` → existing success paths still pass after updating their expected manifest shape.

### Step 3: Make uninstall ownership-aware

Preflight every target before deletion:

- refuse a plugin containing any `legacy-v1` target;
- reread and hash each claimed file, managed block, and JSON value;
- find remaining owners from other manifest plugin entries;
- classify each item as remove or preserve using the rules above;
- treat missing content as already removed, not an error;
- retain Plan 001 fail-closed behavior for unreadable or malformed JSON and Plan 002 containment behavior for every path.

Add `preserved: number` to `UninstallSummary`. Count an item as `removed` only when Soubi actually deletes a file/block/key; count modified, preexisting, and other-owned items as `preserved`. The CLI should display both when preserved is non-zero.

When removing a managed block, delete the file only if:

- the block origin is `plugin`;
- the containing-file `fileOrigin` is `plugin`;
- no other content or managed block remains after removing the exact block and its recorded inserted separator; and
- the current block hash matches.

Otherwise write only the spliced surrounding bytes or preserve the entire file.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 4: Add an adversarial ownership test matrix

Create `packages/soubi/test/install-ownership.test.ts` with table-driven temporary-directory tests. Use at least two plugin IDs and cover:

1. An absent plain file is created and removed.
2. An identical preexisting plain file is neither rewritten nor removed.
3. A differing preexisting plain file conflicts with byte-for-byte preservation of every target and manifest.
4. Two plugins can share identical file content; uninstalling either first leaves the file, and uninstalling the last removes only plugin-origin data.
5. Differing file content or executable intent between plugins conflicts.
6. A user edit after install blocks reinstall and is preserved on uninstall.
7. Two managed instruction blocks coexist in one `AGENTS.md`; reinstall replaces only its own block; uninstall preserves the other block and arbitrary prefix/suffix bytes. A Soubi-inserted block is removed from a preexisting empty or nonempty containing file while the containing file is retained; a fully preexisting identical block is retained. A valid, differing current-plugin block with no manifest owner conflicts before any byte is changed.
8. Duplicate, incomplete, nested, or hand-edited current-plugin markers fail closed.
9. JSON values follow the same absent, identical-preexisting, shared-identical, differing, user-edited, and last-owner rules at key granularity.
10. Canonical JSON hashing treats object key order as equal but preserves array order and primitive types.
11. A version-1 target migrates only when all recorded contents match the new emission; partial harness reinstall and mismatches remain legacy and unchanged.
12. Uninstall refuses a plugin with any legacy target and provides the reinstall instruction.
13. JSON file/top-level origins preserve a preexisting empty or schema-only document, while a plugin-created JSON file is removed after its last unchanged owned property disappears.
14. The manifest contains hashes/origins but no emitted MCP command, argument, environment value, secret-shaped fixture string, or full file content.
15. A conflict in the last target causes zero changes in earlier targets, proving complete preflight.

Retain Plan 002 outside-sentinel and symlink tests. Do not weaken path safety to make ownership tests pass.

**Verify**:

```bash
rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts
rtk pnpm exec tsx --test packages/soubi/test/install.test.ts
```

→ all cases pass; rejected operations preserve destination and manifest bytes.

### Step 5: Document collision and migration behavior

Update `docs/content/docs/cli.mdx` and `docs/content/docs/mcp-and-tools.mdx` to explain:

- managed instruction blocks coexist inside shared instruction files;
- identical files/keys may be shared, but differing content is a conflict;
- user edits are never silently replaced or removed;
- uninstall may report preserved items;
- a legacy manifest target must be safely migrated by reinstall before uninstall.

Keep errors actionable: users should know the harness and path/key to inspect. Do not promise crash rollback until Plan 006 lands.

**Verify**: `rtk rg -n "conflict|managed|preserv|legacy|reinstall" docs/content/docs/cli.mdx docs/content/docs/mcp-and-tools.mdx` → all user-visible behaviors are documented.

### Step 6: Add the release entry

Create `.tegami/2026-07-28-preserve-install-ownership.md`:

```md
---
packages:
  "soubi": patch
---

## Preserve user and shared plugin content

Detect install collisions, merge managed instruction blocks, and remove only unchanged content whose last Soubi owner is being uninstalled.
```

**Verify**: `rtk sed -n '1,12p' .tegami/2026-07-28-preserve-install-ownership.md` → valid `soubi` patch entry with a heading.

### Step 7: Run the repository gates

Run:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

Expected: all commands exit 0 and the canonical check reports `3 built`.

## Test plan

- Model temporary-directory setup and cleanup on `packages/soubi/test/install.test.ts`.
- Put pure canonical-hash, marker-splice, manifest-validation, and decision tables in `packages/soubi/test/install-ownership.test.ts`; then exercise the same helpers through public `installPlugin`/`uninstallPlugin` calls.
- Run every collision case against an outside sentinel and saved manifest bytes so "aborted before mutation" is machine-checked.
- Retain the original successful Amp/Kiro/Droid merge-and-uninstall test as the backward-behavior regression, updating only its expected manifest schema and new summary field.
- Run targeted ownership and installer tests before the full Node test suite.

## Done criteria

- [ ] `rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts` exits 0 with all 15 ownership/migration groups covered.
- [ ] `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts` exits 0.
- [ ] Differing preexisting, other-plugin, and post-install-edited content is never overwritten or deleted.
- [ ] Identical shared content survives until the last plugin owner leaves, and identical preexisting content always survives.
- [ ] Managed instruction operations preserve all bytes outside the selected block.
- [ ] A serialized v2 manifest contains no secret-shaped fixture value or full emitted content.
- [ ] Version-1 migration/uninstall follows the explicit fail-closed rules.
- [ ] `rtk pnpm lint`, package typecheck, `rtk pnpm test`, canonical check, and `rtk pnpm build` all exit 0.
- [ ] `rtk git status --short` lists no files outside this plan's scope.
- [ ] The Plan 004 row in `plans/README.md` is updated.

## STOP conditions

Stop and report if:

- Plans 001 or 002 are not complete, or their validators/containment boundary cannot be preserved;
- current package compatibility policy requires destructive version-1 uninstall instead of the safe reinstall-first migration described here;
- an adapter emits an output intended to coexist in a shared plain-text destination but does not use `managedInstructions`, or mixes a managed block with additional generated bytes that cannot be separated safely. Plugin-scoped frontmatter instruction/skill files do **not** trigger this condition; handle them as ordinary collision-checked plain files;
- a harness requires last-writer-wins semantics for differing shared JSON values;
- implementing full predictable-conflict preflight would require the rollback machinery explicitly reserved for Plan 006;
- a required ownership decision cannot be made without storing user content or secrets in the manifest.

## Maintenance notes

- Any new mergeable config format needs key-level ownership rules before being added to `MERGEABLE`.
- Keep marker construction and parsing on one shared contract; update both tests whenever the marker syntax changes.
- SHA-256 here identifies expected content; it is not an authentication mechanism.
- New manifest versions must retain strict validators and an explicit fail-closed migration path.
- Do not collapse `preexisting` into `plugin`: that distinction is what keeps identical user content from being deleted later.
