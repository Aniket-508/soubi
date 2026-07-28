# Plan 006: Make install and uninstall recoverable transactions

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/src/install.ts packages/soubi/src/install-transaction.ts packages/soubi/test/install.test.ts packages/soubi/test/install-transaction.test.ts docs/content/docs/cli.mdx .tegami/2026-07-28-recover-install-transactions.md` Plans 001, 002, 004, and 005 are expected to have changed installer code and tests. Confirm all four rows are `DONE`, confirm the live manifest is the version-2 ownership model from Plan 004, and compare other drift with the current failure window below. Stop rather than adapting this journal to an unknown manifest or mutation model.

## Status

- **Priority**: P1
- **Effort**: L
- **Risk**: HIGH
- **Depends on**: `plans/004-preserve-install-ownership.md`, `plans/005-correct-install-destinations.md`
- **Category**: reliability / data integrity
- **Source finding**: F6
- **Planned at**: commit `1c39e9e`, 2026-07-28

## Why this matters

Install currently mutates files for every target concurrently and writes the ownership manifest only afterward. Uninstall deletes content concurrently and then removes the manifest entry. If any write, chmod, delete, JSON rewrite, process termination, or machine interruption occurs in between, destination state and ownership state diverge. A retry cannot reliably tell what completed, and uninstall may orphan or misidentify content.

Plans 001, 002, and 004 make state valid, contained, and ownership-aware, but they intentionally do not roll back unexpected I/O failures. This plan adds a single-writer lock, a private on-disk transaction journal with preimages, atomic per-file replacement, manifest-last commit, and idempotent recovery on the next install/uninstall/list operation.

## Current state

At commit `1c39e9e`, target mutation starts before the manifest update in `packages/soubi/src/install.ts:245-260`:

```ts
const results = await Promise.all(
  targets.map((target) => {
    const priorTarget = prior.find((t) => t.harness === target.harness);
    return processTarget(target, priorTarget);
  })
);

const summaries = results.map((r) => r.summary);
const newTargets = results.map((r) => r.newTarget);

const touched = new Set(newTargets.map((t) => t.harness));
const preserved = prior.filter((t) => !touched.has(t.harness));
manifest.plugins[pluginId] = { targets: [...newTargets, ...preserved] };
await writeManifest(base, manifest);
```

Uninstall has the same window at `packages/soubi/src/install.ts:278-298`:

```ts
const summaries = await Promise.all(
  entry.targets.map(async (target) => {
    const fileRms = target.files.map((rel) =>
      fs.rm(path.join(target.dir, rel), { force: true })
    );
    const jsonRms = target.json.map((json) =>
      removeJsonKeys(target.dir, json.file, json.container, json.keys)
    );
    await Promise.all([...fileRms, ...jsonRms]);
    // ...
  })
);

manifest.plugins = Object.fromEntries(
  Object.entries(manifest.plugins).filter(([key]) => key !== pluginId)
) as Manifest["plugins"];
await writeManifest(base, manifest);
```

Plan 004 is expected to replace these exact structures with preflighted ownership mutations, but unless it already implemented a durable transaction, the essential ordering remains: multiple destination mutations precede one manifest write.

Plan 002 establishes that every logical and real mutation path stays within the selected base. Preserve that invariant for journals, backups, staged files, lock files, and symlink-resolved mutation targets.

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Transaction tests | `rtk pnpm exec tsx --test packages/soubi/test/install-transaction.test.ts` | failure/crash/recovery matrix passes |
| Installer tests | `rtk pnpm exec tsx --test packages/soubi/test/install.test.ts packages/soubi/test/install-ownership.test.ts` | existing semantics remain |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0 |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `packages/soubi/src/install-transaction.ts` (create)
- `packages/soubi/src/install.ts`
- `packages/soubi/test/install-transaction.test.ts` (create)
- `packages/soubi/test/install.test.ts`
- `packages/soubi/test/install-ownership.test.ts`
- `docs/content/docs/cli.mdx`
- `.tegami/2026-07-28-recover-install-transactions.md` (create)
- `plans/README.md` (status update only)

**Out of scope**:

- Distributed/network-filesystem locking guarantees.
- Continuing after an unexplained recovery conflict.
- Storing backups outside the selected install base.
- Retaining successful transaction history.
- Changing collision, legacy-migration, or containment policy from prior plans.
- Making compilation/build output transactional.
- Adding a database or external locking dependency.

## Git workflow

- Branch: `codex/006-recover-install-transactions`
- Use focused conventional commits, for example `fix(install): recover interrupted filesystem transactions`.
- Do not push or open a pull request unless explicitly instructed.
- Keep fault-injection tests in the same commit as the transaction engine.

## Required on-disk model

All internal state lives beneath the already-contained install base:

```text
.soubi/
  install.lock
  manifest.json
  transactions/
    <random-id>/
      journal.json
      before/
        <opaque-index>
      after/
        <opaque-index>
```

Permissions:

- `.soubi/transactions/<id>`, `before`, and `after`: mode `0700`;
- lock, journal, backup, and staged files: mode `0600`;
- restored/final destination modes come from the recorded snapshots/emissions, not from the private staging mode.

The journal is strict versioned JSON and contains only:

- journal version, random transaction ID, operation (`install`/`uninstall`), plugin ID, creation time, and state;
- base-relative logical destination paths plus their Plan 002 canonical contained targets;
- before/after existence, SHA-256, mode bits, and opaque backup/stage filename;
- old/new manifest existence and SHA-256;
- no file bytes, JSON values, command arguments, environment values, or secrets.

Sensitive bytes may exist temporarily in the private `before`/`after` files because rollback requires them. They must never appear in `journal.json`, console output, or errors, and the whole transaction directory must be removed after verified commit or rollback.

Journal states:

```ts
type TransactionState = "prepared" | "applying" | "manifest-committed";
```

Do not rely solely on the state string after a crash. Recovery compares actual manifest and destination hashes with the journal's before/after hashes.

## Required transaction protocol

The protocol is:

1. Acquire the install-base lock before reading the manifest or destinations.
2. Recover any prior unfinished transaction.
3. Run all Plan 001/002/004 validation and preflight; compute a deterministic list of complete-file before/after mutations and the new manifest bytes.
4. Create the private transaction directory and write/fsync every required preimage and staged after-image.
5. Atomically write/fsync `journal.json` in `prepared` state.
6. Change the journal atomically to `applying`.
7. Apply destination mutations sequentially. Replace regular-file contents via a same-directory mode-`0600` temporary file, file `fsync`, chmod to the intended mode, then rename. Deletes occur only after the current snapshot still matches the recorded before state.
8. Atomically replace `.soubi/manifest.json` last, using a same-directory temp file and file `fsync`.
9. Atomically mark the journal `manifest-committed`.
10. Verify destination and manifest after-hashes, remove the transaction directory, and release the lock in `finally`.

Where supported, fsync the containing directory after rename/removal. Ignore only documented platform errors such as `EINVAL`/`ENOTSUP` for directory fsync; propagate all other failures.

For a contained symlink from Plan 002, mutate the resolved contained target without replacing the symlink node. If the existing path topology cannot be represented unambiguously, stop before mutation.

## Recovery rules

Recovery is idempotent:

- If the manifest hash equals the recorded after-hash and every destination equals its after snapshot, the transaction committed; mark/clean it without rollback.
- If the manifest equals its before snapshot, inspect every destination:
  - current equals before: it was not applied; leave it;
  - current equals after: restore the recorded preimage, or remove it if it was previously absent;
  - current equals neither: stop, retain the transaction directory, and report the exact path as a manual recovery conflict.
- If the manifest equals neither before nor after, stop without changing any destination or journal.
- Never restore one path after another path has already produced an unexplained mismatch. Validate the complete recovery decision first, then perform restoration.
- After restoration, verify all before snapshots and remove the recovered transaction directory.

This comparison prevents recovery from overwriting user changes made after a crash.

## Lock rules

Acquire `.soubi/install.lock` with exclusive creation (`open` flag `"wx"`). The strict JSON body contains a random token, PID, hostname, and start time.

If the lock exists:

1. Validate it; malformed lock state fails closed with its path.
2. If hostname differs, or the recorded PID appears alive (`process.kill(pid, 0)` succeeds or returns `EPERM`), abort with a concise "another Soubi operation may be running" message.
3. If the local PID returns `ESRCH`, atomically rename the stale lock to a token-specific recovery name before attempting a new exclusive lock.
4. Only the process that wins that rename may recover; concurrent contenders retry exclusive creation once and otherwise abort.
5. Remove both the active lock and any claimed stale-lock file in `finally`, but only after comparing the token so one process cannot remove another process's lock.

If PID liveness cannot be determined safely, abort and provide the lock path; do not use an age timeout to seize it.

`listInstalled` does not mutate plugin destinations, but it must acquire the same lock long enough to recover/verify pending state before returning names.

## Steps

### Step 1: Build the strict transaction engine

Create `packages/soubi/src/install-transaction.ts` with:

- strict journal/lock validators and version constants;
- contained internal-path creation using Plan 002;
- secure directory/file creation with explicit modes;
- exclusive lock acquisition/release using the protocol above;
- snapshot/hash helpers for absent files, regular files, safe contained symlink targets, and relevant mode bits;
- same-directory atomic write and verified delete helpers;
- prepare, apply, commit, rollback, cleanup, and recover functions;
- a small internal `FileOps`/phase-hook seam so tests can inject failures without monkey-patching Node globals.

Do not export this module through the public package entry points.

Every error must name the phase and logical path, retain `cause`, and avoid file contents. Use random IDs from `node:crypto`; do not derive private filenames from user-controlled paths.

Keep all mutation ordering in this module. Callers provide a fully preflighted list such as:

```ts
interface FileMutation {
  logicalPath: string;
  absolutePath: string;
  after: { contents: Buffer; mode: number } | null;
}
```

The engine itself snapshots `before`, verifies that the path is still in the preflighted state, and writes the supplied final manifest bytes last.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 2: Convert ownership decisions into one mutation plan

Refactor Plan 004's install/uninstall apply phase in `packages/soubi/src/install.ts`:

- keep strict reads, containment checks, ownership decisions, conflict aggregation, and summaries;
- group all changes to the same canonical destination into one final complete-file mutation so two managed blocks or JSON updates never race;
- sort mutations by portable logical path for deterministic tests and logs;
- serialize the complete new version-2 manifest once;
- pass mutations and manifest bytes to one transaction call;
- return summaries only after commit.

Remove target-level and file-level `Promise.all` mutation. Read-only preflight may remain concurrent only if error ordering is made deterministic.

For install/uninstall with no effective destination or manifest change, skip creating a transaction. A dry run continues to perform no lock or writes.

**Verify**:

```bash
rtk pnpm exec tsx --test packages/soubi/test/install.test.ts
rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts
```

→ existing ownership and summary behavior passes.

### Step 3: Recover before every manifest-facing operation

Wrap `installPlugin`, `uninstallPlugin`, and `listInstalled` with the lock:

1. resolve/validate the selected base and internal `.soubi` paths;
2. acquire or safely claim a stale local lock;
3. recover any one pending transaction;
4. perform the requested operation;
5. release only the caller's lock in `finally`.

Reject more than one unfinished transaction directory; the exclusive protocol should make that impossible and guessing an order could destroy evidence. Ignore no unknown files inside a transaction directory.

Avoid nested lock acquisition by factoring unlocked internal operations rather than calling one public operation from another.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 4: Add deterministic failure and rollback tests

Create `packages/soubi/test/install-transaction.test.ts`. Use temporary bases, sentinel user files, and the injected `FileOps`/phase hook to fail:

- while writing preimages;
- after journal preparation but before mutation;
- after each destination mutation position;
- during chmod;
- during destination rename/delete;
- before manifest replacement;
- after manifest replacement but before journal state update;
- during cleanup.

For every pre-commit error that returns to the caller, assert automatic rollback restores destination contents, existence, modes, and manifest bytes. For post-manifest cleanup failure, assert a later operation recognizes the committed hashes and cleans without rolling back.

Also assert:

- transaction paths are contained and private modes are correct;
- journal JSON contains none of several secret-shaped fixture strings;
- manifest is always the last logical mutation;
- same destination mutations are coalesced;
- rollback itself is idempotent.

Use a deterministic operation log in the injected seam rather than depending on filesystem enumeration order.

**Verify**: `rtk pnpm exec tsx --test packages/soubi/test/install-transaction.test.ts` → the full injected failure matrix passes.

### Step 5: Exercise abrupt-process recovery and locking

Add subprocess-based cases to the same test file. The parent test should spawn a Node process using the workspace's `tsx` loader and call the internal transaction engine against a temp base. Coordinate through stdout phase labels or a test-only phase hook, then terminate the child after at least one destination mutation without allowing its `finally` rollback to run.

Assert:

1. the next installer/list process detects the dead local PID, claims the stale lock, restores the complete before state, removes transaction artifacts, and proceeds;
2. killing after manifest replacement results in committed cleanup rather than rollback;
3. a concurrently live lock rejects a second process without destination changes;
4. malformed, foreign-host, or indeterminate lock state fails closed;
5. a recovery destination changed to neither before nor after is preserved, recovery stops, and its journal remains for diagnosis.

Keep process deadlines bounded and ensure child processes are terminated in test `finally` blocks.

**Verify**: `rtk pnpm exec tsx --test packages/soubi/test/install-transaction.test.ts` → crash and lock cases pass repeatedly without leaked child processes.

### Step 6: Document atomicity and recovery behavior

Update `docs/content/docs/cli.mdx` install/uninstall sections to state:

- only one Soubi install/list/uninstall operation may use a base at a time;
- install and uninstall either commit the manifest last or roll back;
- interrupted operations are recovered on the next manifest-facing command;
- recovery stops rather than overwriting a file changed after interruption;
- unresolved state and lock paths live under `.soubi` for diagnosis.

Do not claim protection from direct concurrent edits by unrelated programs or distributed filesystem failure.

**Verify**: `rtk rg -n "transaction|recover|lock|interrupted|\\.soubi" docs/content/docs/cli.mdx` → the operational contract is discoverable.

### Step 7: Add the release entry

Create `.tegami/2026-07-28-recover-install-transactions.md`:

```md
---
packages:
  "soubi": patch
---

## Recover interrupted installs

Commit install and uninstall changes through a private journal, roll back failed mutations, and recover safely after an interrupted process.
```

**Verify**: `rtk sed -n '1,12p' .tegami/2026-07-28-recover-install-transactions.md` → valid `soubi` patch entry with a heading.

### Step 8: Run the repository gates

Run:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

Expected: every command exits 0, the crash tests leak no lock/transaction state, and the canonical check reports `3 built`.

## Test plan

- Follow `packages/soubi/test/install.test.ts` for temporary-base lifecycle and public API assertions.
- Put deterministic unit/integration fault injection in `packages/soubi/test/install-transaction.test.ts`; cover every journal phase and every filesystem mutation primitive.
- Add bounded subprocess tests for actual process termination and live-lock contention. Always terminate children and remove temp bases in `finally`.
- Re-run Plan 004 ownership tests unchanged to prove transactions did not alter collision, migration, or preserved-item decisions.
- Use exact before/after bytes, file modes, manifest hashes, and leaked-path scans as assertions; do not rely only on returned summaries.

## Done criteria

- [ ] `rtk pnpm exec tsx --test packages/soubi/test/install-transaction.test.ts` exits 0 across injected failure, crash, recovery, and locking cases.
- [ ] Every install/uninstall holds a token-checked base lock and writes the manifest last.
- [ ] Every ordinary pre-commit failure restores exact before bytes, existence, and relevant modes.
- [ ] A killed process is recovered idempotently on the next manifest-facing operation.
- [ ] Recovery preserves and reports a path matching neither recorded snapshot.
- [ ] Journal JSON contains no secret-shaped fixture values and private state has the required modes.
- [ ] Live, malformed, foreign-host, and indeterminate locks fail closed.
- [ ] Ownership, containment, and legacy migration tests remain unchanged and pass.
- [ ] `rtk pnpm lint`, package typecheck, `rtk pnpm test`, canonical check, and `rtk pnpm build` all exit 0.
- [ ] `rtk git status --short` lists no files outside this plan's scope.
- [ ] The Plan 006 row in `plans/README.md` is updated.

## STOP conditions

Stop and report if:

- the live manifest or ownership model is not Plan 004's version-2 design;
- Plan 002 cannot return an unambiguous contained canonical mutation target for a symlink used by current tests;
- the supported filesystems cannot provide same-directory atomic rename for destination and manifest writes;
- the project requires safe multi-host/network-filesystem locking;
- rollback would need to overwrite a current state matching neither before nor after;
- an existing transaction/lock implementation already uses a different durable protocol;
- a platform cannot perform PID liveness checks and the product requires automatic stale-lock seizure there. Keep fail-closed behavior and escalate the policy decision.

## Maintenance notes

- Increment and strictly validate the journal version whenever fields or recovery semantics change.
- Keep transaction directories ephemeral; successful history belongs in logs, not alongside recoverable state.
- Add every new destination mutation kind to the failpoint matrix.
- Never reorder manifest replacement before destination verification.
- Treat recovery conflicts as valuable evidence. Preserve the journal and report paths/hashes, never contents.
