/**
 * The Soubi capability map.
 *
 * One declaration per portable feature × harness, plus a finer-grained map for
 * hook events (per event, per handler type, with a flow-control posture). Each
 * cell declares one of the three fallback tiers (`degrade` / `drop` /
 * `unsupported-hard`) or `support`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * IMPORTANT: harness surfaces — especially hooks — change frequently. The data
 * below is a "verified-as-of 2026-Q2" seed snapshot drawn from each harness's
 * docs. Reconfirm against official sources before each release. Adding/refining
 * a row here is the primary way to teach Soubi about a harness change without
 * touching adapter code.
 * ─────────────────────────────────────────────────────────────────────────
 */

import type {
  FallbackTier,
  FeatureKind,
  HarnessId,
  HookEvent,
  HookHandlerType,
  OnUnsupported,
} from "./types.js";

/** Disposition of a single (feature × harness) pair. */
export interface FeatureCapability {
  tier: FallbackTier;
  note?: string;
}

/**
 * Disposition of a single (hook event × harness) pair.
 *
 * `flow` captures the documented "third state" beyond supported/unsupported:
 *  - "blocking"      can block or modify the turn (continue/decision honored)
 *  - "observe-only"  the hook fires and can log, but flow-control fields are
 *                    ignored by the harness (e.g. Gemini pre-compaction /
 *                    post-stream-chunk hooks)
 *  - "none"          not applicable (event isn't represented at all)
 */
export interface HookEventCapability {
  nativeName?: string;
  tier: FallbackTier;
  flow: "blocking" | "observe-only" | "none";
  /** Handler types the harness actually executes for this event. */
  handlerTypes: HookHandlerType[];
  note?: string;
}

export interface HarnessCapabilities {
  harness: HarnessId;
  displayName: string;
  features: Record<FeatureKind, FeatureCapability>;
  /** Per-event hook capabilities. Missing keys default to a `drop` cell. */
  hooks: Partial<Record<HookEvent, HookEventCapability>>;
}

/* -------------------------------------------------------------------------- */
/*  Claude Code — richest surface                                             */
/* -------------------------------------------------------------------------- */

const COMMAND_ONLY: HookHandlerType[] = ["command"];
const ALL_HANDLERS: HookHandlerType[] = ["command", "prompt", "agent"];

// Claude Code hooks natively execute *command* handlers (a command may emit
// JSON to inject context or block). Prompt-/agent-type handlers therefore get
// demoted to `degrade` by `resolveHookTier` and are folded into instructions.
const claudeHook = (
  nativeName: string,
  handlerTypes: HookHandlerType[] = COMMAND_ONLY,
): HookEventCapability => ({
  nativeName,
  tier: "support",
  flow: "blocking",
  handlerTypes,
});

const CLAUDE: HarnessCapabilities = {
  harness: "claude",
  displayName: "Claude Code",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "support" },
    command: { tier: "support" },
    agent: { tier: "support" },
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted into .mcp.json." },
    // Claude custom tools require an MCP server. Soubi generates one from the
    // plugin's tools module and registers it in .mcp.json.
    tool: {
      tier: "support",
      note: "Emitted as a generated MCP stdio server registered in .mcp.json.",
    },
  },
  hooks: {
    SessionStart: claudeHook("SessionStart"),
    Setup: claudeHook("Setup"),
    SessionEnd: claudeHook("SessionEnd"),
    UserPromptSubmit: claudeHook("UserPromptSubmit"),
    UserPromptExpansion: claudeHook("UserPromptExpansion"),
    Stop: claudeHook("Stop"),
    StopFailure: claudeHook("StopFailure"),
    PreToolUse: claudeHook("PreToolUse"),
    PostToolUse: claudeHook("PostToolUse"),
    PostToolUseFailure: claudeHook("PostToolUseFailure"),
    PostToolBatch: claudeHook("PostToolBatch"),
    PermissionRequest: claudeHook("PermissionRequest"),
    PermissionDenied: claudeHook("PermissionDenied"),
    SubagentStart: claudeHook("SubagentStart"),
    SubagentStop: claudeHook("SubagentStop"),
    TeammateIdle: claudeHook("TeammateIdle"),
    TaskCreated: claudeHook("TaskCreated"),
    TaskCompleted: claudeHook("TaskCompleted"),
    FileChanged: claudeHook("FileChanged"),
    CwdChanged: claudeHook("CwdChanged"),
    ConfigChange: claudeHook("ConfigChange"),
    InstructionsLoaded: claudeHook("InstructionsLoaded"),
    WorktreeCreate: claudeHook("WorktreeCreate"),
    WorktreeRemove: claudeHook("WorktreeRemove"),
    Notification: claudeHook("Notification"),
    MessageDisplay: claudeHook("MessageDisplay"),
    PreCompact: claudeHook("PreCompact"),
    PostCompact: claudeHook("PostCompact"),
    Elicitation: claudeHook("Elicitation"),
    ElicitationResult: claudeHook("ElicitationResult"),
  },
};

/**
 * Component-level hooks declared inside a Claude subagent's own frontmatter
 * only support a small subset; a `Stop` hook there auto-converts to a scoped
 * `SubagentStop`. Adapters consult this when emitting per-agent hooks.
 */
export const CLAUDE_COMPONENT_HOOK_EVENTS: readonly HookEvent[] = [
  "PreToolUse",
  "PostToolUse",
  "Stop",
];

/* -------------------------------------------------------------------------- */
/*  Codex CLI — command-type hook handlers only                               */
/* -------------------------------------------------------------------------- */

/**
 * Codex parses `prompt`- and `agent`-type hook handlers but then skips them
 * (no-op). We model that as `degrade` on the event with handlerTypes limited to
 * `command`; the adapter emits the command handlers and warns that other
 * handler types are non-functional.
 */
const codexHook = (nativeName: string): HookEventCapability => ({
  nativeName,
  tier: "support",
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  note: "Codex executes only command-type handlers; prompt/agent handlers are parsed then skipped.",
});

const CODEX: HarnessCapabilities = {
  harness: "codex",
  displayName: "Codex CLI",
  features: {
    instructions: { tier: "support" },
    // No first-class skill concept; fold the skill body into instructions.
    skill: {
      tier: "degrade",
      note: "No skill primitive; skill instructions folded into AGENTS.md / a prompt file.",
    },
    command: { tier: "support" },
    // No subagents; flatten the agent into an instructions section.
    agent: {
      tier: "degrade",
      note: "No subagent primitive; agent flattened into an instructions section.",
    },
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted into .mcp.json." },
    tool: {
      tier: "support",
      note: "Emitted as a generated MCP stdio server registered in .mcp.json.",
    },
  },
  hooks: {
    SessionStart: codexHook("session_start"),
    SessionEnd: codexHook("session_end"),
    UserPromptSubmit: codexHook("user_prompt_submit"),
    PreToolUse: codexHook("pre_tool_use"),
    PostToolUse: codexHook("post_tool_use"),
    Stop: codexHook("stop"),
  },
};

/* -------------------------------------------------------------------------- */
/*  OpenCode — codegen plugin module (functional hooks), not declarative JSON  */
/* -------------------------------------------------------------------------- */

/**
 * OpenCode registers hooks as TypeScript functions returned from a plugin
 * module. Only a handful of canonical events map cleanly onto its functional
 * surface (`tool.execute.before/after`, `event`). The adapter codegens a module
 * rather than translating field names.
 */
const opencodeHook = (
  nativeName: string,
  handlerTypes: HookHandlerType[] = ["command", "function"],
): HookEventCapability => ({
  nativeName,
  tier: "support",
  flow: "blocking",
  handlerTypes,
});

const OPENCODE: HarnessCapabilities = {
  harness: "opencode",
  displayName: "OpenCode",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "support" },
    command: { tier: "support" },
    agent: { tier: "support" },
    // Emitted by codegen into the plugin module.
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted under the `mcp` key of opencode.json." },
    tool: { tier: "support", note: "Codegen'd into the plugin module." },
  },
  hooks: {
    PreToolUse: opencodeHook("tool.execute.before"),
    PostToolUse: opencodeHook("tool.execute.after"),
    // Everything else maps onto the generic `event` callback (observe-style for
    // most, but OpenCode lets the function act, so we keep it blocking-capable).
    SessionStart: opencodeHook("event:session.start"),
    SessionEnd: opencodeHook("event:session.end"),
    UserPromptSubmit: opencodeHook("event:message.submitted"),
    Stop: opencodeHook("event:session.idle"),
    Notification: opencodeHook("event:notification"),
  },
};

/* -------------------------------------------------------------------------- */
/*  Gemini CLI — distinct vocabulary, observability-only events               */
/* -------------------------------------------------------------------------- */

const GEMINI: HarnessCapabilities = {
  harness: "gemini",
  displayName: "Gemini CLI",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "Folded into GEMINI.md context." },
    command: { tier: "support" },
    agent: { tier: "degrade", note: "Flattened into instructions." },
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted into settings.json mcpServers." },
    tool: {
      tier: "support",
      note: "Emitted as a generated MCP stdio server.",
    },
  },
  hooks: {
    PreToolUse: {
      nativeName: "BeforeTool",
      tier: "support",
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
    },
    PostToolUse: {
      nativeName: "AfterTool",
      tier: "support",
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
    },
    // Documented observability-only events: flow-control fields are ignored.
    PreCompact: {
      nativeName: "BeforeCompaction",
      tier: "degrade",
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      note: "Observability-only: continue/decision are ignored; can observe, not block.",
    },
    PostToolBatch: {
      nativeName: "AfterStreamChunk",
      tier: "degrade",
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      note: "Observability-only: continue/decision are ignored.",
    },
  },
};

/* -------------------------------------------------------------------------- */
/*  Cursor — small, edit-centric vocabulary                                   */
/* -------------------------------------------------------------------------- */

const cursorHook = (nativeName: string): HookEventCapability => ({
  nativeName,
  tier: "support",
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
});

const CURSOR: HarnessCapabilities = {
  harness: "cursor",
  displayName: "Cursor",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "Emitted as a project rule (.mdc)." },
    command: { tier: "degrade", note: "Emitted as a rule snippet." },
    agent: { tier: "degrade", note: "Flattened into a rule." },
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted into .cursor/mcp.json." },
    tool: { tier: "drop" },
  },
  // Cursor's native vocab (onPreEdit/onPostEdit/onPreCommit/onApprove + a
  // Stop-like "grind" hook) mapped onto the closest canonical events.
  hooks: {
    PreToolUse: cursorHook("onPreEdit"),
    PostToolUse: cursorHook("onPostEdit"),
    Stop: cursorHook("onStop"),
    PermissionRequest: cursorHook("onApprove"),
  },
};

/* -------------------------------------------------------------------------- */
/*  GitHub Copilot — closest analog to Claude naming, smaller set             */
/* -------------------------------------------------------------------------- */

const copilotHook = (nativeName: string): HookEventCapability => ({
  nativeName,
  tier: "support",
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
});

const COPILOT: HarnessCapabilities = {
  harness: "copilot",
  displayName: "GitHub Copilot",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "Folded into copilot-instructions." },
    command: { tier: "degrade" },
    agent: { tier: "degrade" },
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted into the Copilot MCP config." },
    tool: { tier: "drop" },
  },
  hooks: {
    SessionStart: copilotHook("sessionStart"),
    SessionEnd: copilotHook("sessionEnd"),
    UserPromptSubmit: copilotHook("userPromptSubmitted"),
    PreToolUse: copilotHook("preToolUse"),
    PostToolUse: copilotHook("postToolUse"),
    Stop: copilotHook("agentStop"),
    SubagentStop: copilotHook("subagentStop"),
    PostToolUseFailure: copilotHook("errorOccurred"),
  },
};

/* -------------------------------------------------------------------------- */
/*  Pi — no declarative hooks, no subagents; codegen extensions only          */
/* -------------------------------------------------------------------------- */

const PI: HarnessCapabilities = {
  harness: "pi",
  displayName: "Pi",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "Folded into instructions." },
    command: { tier: "degrade" },
    // Pi has no subagents at all — load-bearing for multi-agent plugins.
    agent: {
      tier: "unsupported-hard",
      note: "Pi has no subagent primitive; nothing meaningful to flatten to.",
    },
    // Hooks are TS extensions only (codegen), no declarative config.
    hook: { tier: "support", note: "Codegen'd as a TypeScript extension." },
    asset: { tier: "support" },
    mcp: {
      tier: "drop",
      note: "Pi has no MCP client surface; MCP servers are dropped.",
    },
    tool: { tier: "support", note: "Codegen'd as a TypeScript extension." },
  },
  hooks: {
    PreToolUse: {
      nativeName: "extension:beforeTool",
      tier: "support",
      flow: "blocking",
      handlerTypes: ["command", "function"],
    },
    PostToolUse: {
      nativeName: "extension:afterTool",
      tier: "support",
      flow: "blocking",
      handlerTypes: ["command", "function"],
    },
  },
};

/* -------------------------------------------------------------------------- */
/*  Registry + lookup helpers                                                 */
/* -------------------------------------------------------------------------- */

export const CAPABILITIES: Record<HarnessId, HarnessCapabilities> = {
  claude: CLAUDE,
  codex: CODEX,
  opencode: OPENCODE,
  gemini: GEMINI,
  cursor: CURSOR,
  copilot: COPILOT,
  pi: PI,
};

/** Default cell for an event a harness doesn't list at all. */
const DROP_HOOK: HookEventCapability = {
  tier: "drop",
  flow: "none",
  handlerTypes: [],
};

/** Map an author override onto a concrete tier. */
export function applyOverride(
  base: FallbackTier,
  override?: OnUnsupported,
): FallbackTier {
  if (!override) return base;
  switch (override) {
    case "fail":
      return "unsupported-hard";
    case "drop":
      return "drop";
    case "degrade":
      return "degrade";
  }
}

export function featureCapability(
  harness: HarnessId,
  feature: FeatureKind,
): FeatureCapability {
  return CAPABILITIES[harness].features[feature];
}

export function hookCapability(
  harness: HarnessId,
  event: HookEvent,
): HookEventCapability {
  return CAPABILITIES[harness].hooks[event] ?? DROP_HOOK;
}

/**
 * Resolve the effective tier for a hook, accounting for the event cell, whether
 * the specific handler type is executable on the target, and an author
 * override. Returns the tier plus the underlying capability for diagnostics.
 */
export function resolveHookTier(
  harness: HarnessId,
  event: HookEvent,
  handlerType: HookHandlerType,
  override?: OnUnsupported,
): { tier: FallbackTier; cap: HookEventCapability } {
  const cap = hookCapability(harness, event);
  let tier = cap.tier;
  // If the event is supported but this handler type isn't executable here,
  // demote to degrade (it'll be emitted but warned as non-functional / folded).
  if (
    (tier === "support" || tier === "degrade") &&
    cap.handlerTypes.length > 0 &&
    !cap.handlerTypes.includes(handlerType)
  ) {
    tier = "degrade";
  }
  return { tier: applyOverride(tier, override), cap };
}

/* -------------------------------------------------------------------------- */
/*  Flattened matrix (one row per feature × harness × tier)                   */
/* -------------------------------------------------------------------------- */

export interface CapabilityRow {
  harness: HarnessId;
  feature: FeatureKind;
  tier: FallbackTier;
  note?: string;
}

/** A flat, inspectable view of the whole feature capability matrix. */
export function capabilityMatrix(): CapabilityRow[] {
  const rows: CapabilityRow[] = [];
  for (const harness of Object.keys(CAPABILITIES) as HarnessId[]) {
    const caps = CAPABILITIES[harness];
    for (const feature of Object.keys(caps.features) as FeatureKind[]) {
      const cell = caps.features[feature];
      rows.push({ harness, feature, tier: cell.tier, note: cell.note });
    }
  }
  return rows;
}
