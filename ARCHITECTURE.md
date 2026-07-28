# Soubi architecture

Soubi compiles **one** file-based plugin definition into the native, installable artifact each agent harness expects. This document explains the two ideas that make that tractable and extensible:

1. the **fallback-tier model** (how Soubi decides what to do when a feature doesn't map cleanly onto a target), and
2. **how a new harness adapter is added**.

It assumes you've skimmed the [README](./README.md) for the folder conventions.

---

## The pipeline

```
plugin folder ──► core/router ──► PortablePlugin ──► compiler ──► adapter.emit() ──► OutputFile[]
   (on disk)      (scan, no wiring)   (one object)    (per target)   (per harness)     (.soubi-out/<harness>/)
```

- **`packages/core`** — zero-dependency. Owns the portable type model (`PortablePlugin`), the **capability map**, the **file-system router**, and a hand-rolled frontmatter parser.
- **`packages/compiler`** — runs a `PortablePlugin` through each requested adapter's `emit()`, aggregates `BuildWarning`s and `BuildFailure`s, and enforces the exclusion rule.
- **`packages/adapters/*`** — one internal workspace per harness. Each implements `emit(plugin): { files, warnings, failures }`.
- **`packages/runtime`** — the `define*` / `file()` authoring helpers.
- **`packages/cli`** — builds the single public `soubi` package, including the CLI and the `soubi/core`, `soubi/compiler`, `soubi/runtime`, and `soubi/adapters` subpaths.

Only `soubi` is published. The other workspaces stay private so their boundaries remain useful for development without becoming separate installation or versioning concerns for users.

The router is the "app-router": dropping `skills/diff-review/SKILL.md` on disk registers a skill with zero manual wiring, exactly like `app/about/page.tsx` registers a route. Authoring TypeScript files (`commands/commit.ts`) are loaded by dynamic `import()`, which is why the CLI runs under `tsx`.

---

## The fallback-tier model

This is the core differentiator from ap-sdk, whose only behavior was a single ambiguous "emit a BuildWarning and keep going." Soubi declares, **per portable feature × per harness**, one of four dispositions:

| Tier | Meaning | What the compiler does |
| --- | --- | --- |
| `support` | lossless native representation | emit the native artifact |
| `degrade` | lossy-but-functional fallback exists | apply it automatically, emit a **warning** |
| `drop` | no representation exists | omit the artifact, emit a **warning**, keep building the rest |
| `unsupported-hard` | feature is load-bearing and can't be faked | **exclude the whole target** with a named **failure** |

The crucial rule, enforced by the compiler exposed at `soubi/compiler`:

> A `drop`/`degrade` never blocks a build. A single `unsupported-hard` failure excludes **only that one target** (with its reason preserved); every other harness still builds. One harness opting out never blocks the rest.

### Where each tier is declared

The defaults live in `packages/core/src/capabilities.ts` as structured data — one cell per `(feature × harness)`, plus a finer per-`(hook event × harness)` map. Examples from the shipped map:

- Claude Code `skill` and `tool` → `support` (tools use a generated MCP server).
- Codex CLI `agent` and `skill` → `support` (TOML agents and Agent Skills).
- Pi `agent` → `drop` with a named warning; `tool` → `support` through a generated extension.

### The "third state": observability-only hooks

Some events are _present but non-blocking_ — they fire and can observe, but the harness ignores `continue`/`decision`. Gemini CLI's pre-compaction and post-stream-chunk hooks are the documented examples. This is modeled explicitly on the hook capability, not collapsed into supported/unsupported:

```ts
PreCompact: {
  nativeName: "BeforeCompaction",
  tier: "degrade",
  flow: "observe-only",      // ← the third state
  handlerTypes: ["command"],
  note: "Observability-only: continue/decision are ignored; can observe, not block.",
}
```

An adapter emitting an `observe-only` hook should still emit it **and** warn that it cannot block/modify — degrade, not drop.

### Handler-type granularity

Event-name support is not the same as handler support. Codex CLI parses `prompt`- and `agent`-type hook handlers and then **skips** them (no-op), while running `command` handlers. The map encodes `handlerTypes` per event, and `resolveHookTier(harness, event, handlerType, override)` demotes a supported event to `degrade` when the specific handler type isn't executable there — so a prompt handler on Codex folds into instructions and warns, instead of silently appearing to work.

### Author override (`onUnsupported`)

Only the author knows whether a feature is cosmetic or load-bearing for _their_ plugin, so every skill/hook/agent accepts:

```ts
onUnsupported?: "drop" | "degrade" | "fail"
```

`applyOverride()` maps these onto tiers (`fail` → `unsupported-hard`). Use `"fail"` to say "if this can't be represented natively, exclude the target rather than ship a degraded plugin." Use `"degrade"`/`"drop"` to soften an otherwise-hard default.

### Codegen vs. static files

Most adapters emit static files. **OpenCode** and **Pi** instead register hooks as TypeScript _functions_, so their adapters codegen plugin/extension modules from portable hook definitions rather than translating field names. See `packages/adapters/opencode/src/index.ts` (`renderPluginModule`) and `packages/adapters/pi/src/index.ts` (`renderExtension`) — portable `PreToolUse`/`PostToolUse` hooks become `tool.execute.before` / `tool.execute.after` on OpenCode and `tool_call` / `tool_result` listeners on Pi. This structural difference is a first-class emission model, not an afterthought.

---

## How to add a new harness adapter

Adding a target is **additive** and touches two places.

### 1. Declare its capabilities (data, in core)

Add a `HarnessCapabilities` entry in `packages/core/src/capabilities.ts`:

```ts
const MY_HARNESS: HarnessCapabilities = {
  harness: "myharness",
  displayName: "My Harness",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "folded into rules" },
    command: { tier: "support" },
    agent: { tier: "unsupported-hard", note: "no subagents" },
    hook: { tier: "support" },
    asset: { tier: "support" },
    tool: { tier: "drop" },
  },
  hooks: {
    PreToolUse: {
      nativeName: "before_tool",
      tier: "support",
      flow: "blocking",
      handlerTypes: ["command"],
    },
    PostToolUse: {
      nativeName: "after_tool",
      tier: "support",
      flow: "blocking",
      handlerTypes: ["command"],
    },
  },
};
```

Then register it in `CAPABILITIES`, and add `"myharness"` to the `HarnessId` union and `ALL_HARNESSES` in `types.ts`.

### 2. Implement `emit()` (logic, in a new package)

Create `packages/adapters/myharness/` mirroring an existing adapter. Implement:

```ts
export const myHarnessAdapter: HarnessAdapter = {
  id: "myharness",
  displayName: "My Harness",
  emit(plugin) {
    // For each feature, consult featureCapability()/resolveHookTier(),
    // then: emit natively (support), apply a fallback + warnDegrade (degrade),
    // warnDrop (drop), or failHard (unsupported-hard).
    return { files, warnings, failures };
  },
};
```

Helpers in core keep adapters uniform: `featureCapability`, `hookCapability`, `resolveHookTier`, `applyOverride`, `recordUnsupported`, `warnDrop`, `warnDegrade`, `failHard`, and `withFrontmatter`. A third-party harness that is not implemented yet can use `makeStubAdapter(...)` to exclude itself with a clear reason; all eight built-in harnesses have concrete emitters.

### 3. Wire it into the CLI

Add the import to `packages/cli/src/adapters.ts` (`ADAPTERS` array and `INSTALL_DIRS`). Done — `build`/`check`/`install`/`dev` pick it up automatically.

---

## Why the split (vs. ap-sdk)

- **Data-driven capabilities.** Harness surfaces change constantly. Teaching Soubi about a change is usually a one-line edit to a capability cell, not an adapter rewrite.
- **Per-feature, per-harness, author-overridable tiers** replace ap-sdk's single global "warn and keep going," so silent hollow-shell installs become explicit, named exclusions.
- **File-system conventions + codegen** mean authors write plugins the way they think about them (folders of files), and harnesses with functional hook models (OpenCode, Pi) still get correct artifacts.

> ⚠️ **Capability data is a snapshot.** The values in `capabilities.ts` are a "verified-as-of" seed. Harness hook surfaces in particular change frequently; reconfirm against each harness's official docs before a release. The map is deliberately the _single source of truth_ so this reverification is localized.
