# Plan 005: Install root-oriented harness artifacts at the selected base

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `rtk git diff --stat 1c39e9e..HEAD -- packages/soubi/src/adapters.ts packages/soubi/src/install-layout.ts packages/soubi/src/install-ownership.ts packages/soubi/src/install.ts packages/soubi/src/index.ts packages/soubi/test/install-layout.test.ts packages/soubi/test/install-ownership.test.ts docs/content/docs/cli.mdx docs/content/docs/harnesses.mdx .tegami/2026-07-28-correct-install-destinations.md` Plan 004 is expected to have changed installer behavior, `index.ts` summary rendering, and tests. Confirm its row is `DONE`; then compare any layout drift with the current mapping and native output excerpts below. Stop if current harness documentation or adapter outputs contradict the destination matrix in this plan.
>
> **Reconciled after Plan 004 review**: moving multiple harnesses to the same base exposes same-install and same-plugin sibling ownership that dedicated harness directories previously hid. The executor must apply Plan 004's collision rules across the complete selected target batch before mutation; it must not let two target plans independently write the same destination.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: `plans/004-preserve-install-ownership.md`
- **Category**: bug
- **Source finding**: F3
- **Planned at**: commit `1c39e9e`, 2026-07-28

## Why this matters

Cursor, GitHub Copilot, and Windsurf adapters already emit repository-relative native paths such as `.cursor/commands/...`, `.github/skills/...`, `.vscode/mcp.json`, and root `AGENTS.md`. The CLI additionally prefixes those outputs with `.cursor`, `.github/copilot`, or `.windsurf`. A normal install therefore creates invalid paths such as `.cursor/.cursor/commands/...` and `.github/copilot/.vscode/mcp.json`, while putting root instructions under the wrong directory.

This plan makes the install-root policy explicit and testable, changes only the three mappings proven to be repository-root-oriented, and prints final base-relative paths in dry-run output. It depends on Plan 004 because moving `AGENTS.md` and shared config into the repository root must use managed-block and collision-safe ownership semantics.

## Current state

The mapping at `packages/soubi/src/adapters.ts:36-49` is:

```ts
export const INSTALL_DIRS: Record<HarnessId, string> = {
  amp: ".",
  claude: ".claude",
  codex: ".codex",
  copilot: ".github/copilot",
  cursor: ".cursor",
  droid: ".factory",
  gemini: ".gemini",
  hermes: ".",
  kiro: ".",
  opencode: ".opencode",
  pi: ".pi",
  windsurf: ".windsurf",
};
```

The CLI then joins each adapter output to that mapping at `packages/soubi/src/index.ts:114-115` and `packages/soubi/src/index.ts:257-264`:

```ts
const installDirFor = (harness: string): string =>
  INSTALL_DIRS[harness as HarnessId] ?? `.${harness}`;

// ...
const targets = result.outputs
  .filter((o) => !o.excluded)
  .map((o) => ({
    dir: path.join(base, installDirFor(o.harness)),
    displayName: o.displayName,
    files: o.files,
    harness: o.harness,
  }));
```

Dry-run prints the target directory and the unjoined output separately:

```ts
console.log(`  ${t.displayName} → ${t.dir}`);
for (const f of t.files) {
  console.log(`      + ${f.path}`);
}
```

The repository's own native-format table in `docs/content/docs/harnesses.mdx:34-36` specifies:

```md
| **Cursor** | `AGENTS.md`, `.cursor/commands/`, `.cursor/mcp.json` | ... | | **GitHub Copilot** | `.github/skills/`, `.github/prompts/`, `.github/agents/`, `.github/copilot/hooks.json`, `.vscode/mcp.json` | ... | | **Windsurf** | `AGENTS.md`, `.windsurf/skills/`, `.windsurf/workflows/`, `mcp_config.json` | ... |
```

Representative adapter outputs agree with that table:

- Cursor emits `AGENTS.md`, `.cursor/commands/...`, and `.cursor/mcp.json`.
- Copilot emits `.github/skills/...`, `.github/prompts/...`, `.github/agents/...`, `.github/copilot/hooks.json`, `.github/copilot-instructions.md`, and `.vscode/mcp.json`.
- Windsurf emits `AGENTS.md`, `.windsurf/skills/...`, `.windsurf/workflows/...`, and `mcp_config.json`.

These are complete paths relative to the selected install base; prefixing them again is the defect.

## Commands you will need

In this workspace, prefix shell commands with `rtk`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Install dependencies | `rtk pnpm install --frozen-lockfile` | exit 0 |
| Layout tests | `rtk pnpm exec tsx --test packages/soubi/test/install-layout.test.ts` | all final-path assertions pass |
| Ownership tests | `rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts` | root collisions remain safe |
| Package typecheck | `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` | exit 0 |
| Full tests | `rtk pnpm test` | all tests pass |
| Lint | `rtk pnpm lint` | exit 0 |
| Canonical check | `rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode` | `3 built`, no failures |
| Full build | `rtk pnpm build` | exit 0 |

## Scope

**In scope** (the only files to modify):

- `packages/soubi/src/adapters.ts`
- `packages/soubi/src/install-layout.ts` (create)
- `packages/soubi/src/install-ownership.ts`
- `packages/soubi/src/install.ts`
- `packages/soubi/src/index.ts`
- `packages/soubi/test/install-layout.test.ts` (create)
- `packages/soubi/test/install-ownership.test.ts`
- `docs/content/docs/cli.mdx`
- `docs/content/docs/harnesses.mdx`
- `.tegami/2026-07-28-correct-install-destinations.md` (create)
- `plans/README.md` (status update only)

**Out of scope**:

- Changing adapter-emitted paths. The outputs already match the documented native layouts.
- Reclassifying Claude, Codex, Gemini, OpenCode, Pi, Droid, or other install roots without separate evidence from their install/discovery model.
- Bypassing Plan 002 containment for custom harness fallback directories.
- Changing collision behavior; use the Plan 004 policy.
- Global-only Hermes/Windsurf MCP merge automation. This plan only fixes where the currently emitted artifact lands.
- Redesigning build output under `.soubi-out`; this is install-only.

## Git workflow

- Branch: `codex/005-correct-install-destinations`
- Use focused conventional commits, for example `fix(install): resolve root-oriented harness paths correctly`.
- Do not push or open a pull request unless explicitly instructed.

## Required destination matrix

Use this exact change:

| Harness | Current install root | Required install root | Rationale |
| --- | --: | --: | --- |
| Cursor | `.cursor` | `.` | output already contains `.cursor/`; `AGENTS.md` is repository-root |
| GitHub Copilot | `.github/copilot` | `.` | output spans `.github/` and `.vscode/` |
| Windsurf | `.windsurf` | `.` | output spans root files and `.windsurf/` |

Every other `INSTALL_DIRS` entry remains unchanged in this plan.

## Steps

### Step 1: Centralize install-path resolution

Create `packages/soubi/src/install-layout.ts` and move the private `installDirFor` policy out of `index.ts`. Export internal functions:

```ts
installDirFor(harness: string): string
resolveInstallTarget(base: string, harness: string): string
formatInstalledPath(base: string, targetDir: string, artifactPath: string): string
```

Requirements:

- known harnesses use `INSTALL_DIRS`;
- the existing `.${harness}` fallback remains for loaded custom adapters;
- `resolveInstallTarget` returns an absolute path contained by the absolute base, using Plan 002 helpers rather than trusting the map or custom ID;
- `formatInstalledPath` joins the validated artifact path to the target and returns a portable base-relative display path, or `"."` only for the base itself;
- no helper is re-exported through Soubi's public package entry points.

Update `index.ts` to use this module for target construction and dry-run display. Do not duplicate path rules in the CLI.

**Verify**: `rtk pnpm exec tsc --build packages/soubi/tsconfig.json` → exit 0.

### Step 2: Correct only the proven root-oriented mappings

In `packages/soubi/src/adapters.ts`, set:

```ts
copilot: ".",
cursor: ".",
windsurf: ".",
```

Leave the other nine entries byte-for-byte unchanged. Add an adjacent comment explaining that these adapters emit repository-relative paths spanning root or multiple top-level directories, so the install base itself is their target.

Do not remove `INSTALL_DIRS`; it remains the single explicit policy table.

**Verify**: `rtk rg -n -A 14 "INSTALL_DIRS" packages/soubi/src/adapters.ts` → exactly the three required entries changed.

### Step 3: Make dry-run show final destinations

Change dry-run output so every artifact line includes its final path relative to the selected base. For example:

```text
Cursor → .
    + AGENTS.md
    + .cursor/commands/review.md
    + .cursor/mcp.json
```

Do not display `.cursor/.cursor/...`, absolute paths for local installs, or a target-dir/relative-file pair that users must mentally combine. For global installs, retain the existing `~ (global)` header but keep artifact lines home-relative.

Use the central formatter from Step 1, and preserve the existing excluded target reporting and exit semantics.

**Verify**: run a dry install against the canonical example for the affected harnesses:

```bash
rtk pnpm soubi install --cwd examples/diff-river --harness cursor,copilot,windsurf --dry-run
```

→ every printed artifact matches the required base-relative layout and no segment is duplicated.

### Step 4: Add final-path regressions

Create `packages/soubi/test/install-layout.test.ts`. Compile the canonical fixture or a minimal in-memory plugin through the actual built-in adapters, then resolve each emitted file through the production install-layout helper.

Assert:

- Cursor final paths include `AGENTS.md`, a path under `.cursor/commands/`, and `.cursor/mcp.json`.
- Copilot final paths include paths under `.github/skills/`, `.github/prompts/`, `.github/agents/`, `.github/copilot/`, plus `.github/copilot-instructions.md` and `.vscode/mcp.json` when the fixture emits the corresponding features.
- Windsurf final paths include `AGENTS.md`, paths under `.windsurf/skills/` and `.windsurf/workflows/`, plus `mcp_config.json` when emitted.
- No affected final path contains `.cursor/.cursor`, `.github/copilot/.github`, `.github/copilot/.vscode`, or `.windsurf/.windsurf`.
- The other nine harness roots still resolve to their existing mapping.
- An unsafe custom harness ID/fallback is rejected inside the base by Plan 002 rather than escaping it.

Add Plan 004 integration cases for the newly shared root:

- Install two different plugin IDs, one targeting Cursor and one targeting Windsurf, into the same base. Their distinct generated instruction blocks must coexist in root `AGENTS.md`; uninstalling either plugin must leave the other block and surrounding bytes.
- Preflight one plugin's complete selected-target batch before any target mutates the filesystem. Group outputs by final contained destination. Equal plain-file bytes and executable intent may share; different bytes or modes conflict. For managed outputs, equal complete blocks for the same plugin may share, but different Cursor/Windsurf blocks use the same plugin marker and therefore conflict before any write. Apply the equivalent equality rule to duplicate mergeable-JSON values.
- Include sibling `owned-v2` target records belonging to the same plugin when reinstalling one harness, so a partial reinstall cannot silently diverge from or delete a path/value still claimed by another installed harness. Uninstalling the whole plugin still evaluates all of that plugin's targets as one removal unit.
- Assert a conflict in the last selected target leaves an earlier absent target and the manifest unchanged. Do not permit sequential last-writer-wins behavior merely because both targets are part of one CLI invocation.

If the implementation computes target plans independently, add a deterministic batch-preflight/coalescing step in `install.ts` before applying their writes and deletes. Use normalized final paths and the existing Plan 002 containment helpers. Any deduplication must retain one ownership record per harness while applying at most one equivalent filesystem mutation per final path.

Do not assert only `INSTALL_DIRS` strings. The regression must cover `base + install root + actual adapter OutputFile.path`, which is where the bug occurred.

**Verify**:

```bash
rtk pnpm exec tsx --test packages/soubi/test/install-layout.test.ts
rtk pnpm exec tsx --test packages/soubi/test/install-ownership.test.ts
```

→ all final-path and shared-root ownership cases pass.

### Step 5: Document install-root semantics

In `docs/content/docs/cli.mdx`, explain that `--dest` is the repository/install base and that each adapter supplies complete native paths beneath it. Include the three corrected examples.

In `docs/content/docs/harnesses.mdx`, clarify that the representative outputs for Cursor, Copilot, and Windsurf are final paths relative to the selected base, not paths nested under another harness directory.

Do not imply every harness installs at root; several plugin-bundle harnesses retain dedicated target roots.

**Verify**: `rtk rg -n "selected.*base|repository.*relative|\\.vscode/mcp|\\.cursor/commands" docs/content/docs/cli.mdx docs/content/docs/harnesses.mdx` → destination semantics and affected examples are explicit.

### Step 6: Add the release entry

Create `.tegami/2026-07-28-correct-install-destinations.md`:

```md
---
packages:
  "soubi": patch
---

## Install root-oriented harness files correctly

Place Cursor, GitHub Copilot, and Windsurf artifacts at their documented repository-relative paths instead of duplicating their native directories.
```

**Verify**: `rtk sed -n '1,12p' .tegami/2026-07-28-correct-install-destinations.md` → valid `soubi` patch entry with a heading.

### Step 7: Run the repository gates

Run:

```bash
rtk pnpm lint
rtk pnpm exec tsc --build packages/soubi/tsconfig.json
rtk pnpm test
rtk pnpm soubi install --cwd examples/diff-river --harness cursor,copilot,windsurf --dry-run
rtk pnpm soubi check --cwd examples/diff-river --harness claude,codex,opencode
rtk pnpm build
```

Expected: every command exits 0, dry-run paths are correct, and the canonical check reports `3 built`.

## Test plan

- Build final-path assertions from real built-in adapter output, following the compile fixture pattern in `packages/soubi/test/harnesses.test.ts`.
- Test the pure layout helper with a synthetic absolute base, all 12 built-in harness IDs, and one unsafe custom ID.
- Exercise the real installer for both the cross-plugin root `AGENTS.md` coexistence case and same-plugin selected-target collision preflight in `packages/soubi/test/install-ownership.test.ts`.
- Use the canonical example dry-run as the CLI rendering regression; assert its important paths in the automated layout test rather than snapshotting terminal decoration.

## Done criteria

- [ ] `rtk pnpm exec tsx --test packages/soubi/test/install-layout.test.ts` exits 0.
- [ ] Cursor, Copilot, and Windsurf final paths match the documented base-relative native layouts.
- [ ] No affected final path contains a duplicated native prefix.
- [ ] The other nine `INSTALL_DIRS` entries remain unchanged.
- [ ] Dry-run prints the final contained base-relative path for each artifact.
- [ ] Different plugins' Cursor and Windsurf instruction blocks coexist in root `AGENTS.md`; one plugin's divergent same-marker target outputs fail before mutation.
- [ ] Same-plugin sibling target ownership is honored on partial reinstall, and equivalent batch mutations are applied once.
- [ ] `rtk pnpm lint`, package typecheck, `rtk pnpm test`, canonical check, and `rtk pnpm build` all exit 0.
- [ ] `rtk git status --short` lists no files outside this plan's scope.
- [ ] The Plan 005 row in `plans/README.md` is updated.

## STOP conditions

Stop and report if:

- Plan 004 is not complete or root-level `AGENTS.md` cannot be merged safely;
- current official harness behavior or the adapter outputs no longer match the repository's native-format table;
- a corrected adapter actually expects a plugin-specific destination supplied outside its emitted paths;
- fixing one of the other nine mappings appears necessary. Record it as a new finding instead of broadening this change;
- a custom adapter fallback cannot be contained without changing the public custom-adapter contract.

## Maintenance notes

- Whenever an adapter starts emitting a root file or paths under multiple top-level directories, revisit its `INSTALL_DIRS` entry and final-path tests.
- Treat adapter output paths as complete relative paths; avoid split ownership of a prefix between the adapter and CLI.
- Keep tests focused on final resolved paths so future refactors cannot recreate double-prefix bugs behind a different helper.
