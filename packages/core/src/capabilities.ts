import type {
  FallbackTier,
  FeatureKind,
  HarnessId,
  HookEvent,
  HookHandlerType,
  OnUnsupported,
} from "./types.js";

export interface FeatureCapability {
  tier: FallbackTier;
  note?: string;
}

export interface HookEventCapability {
  nativeName?: string;
  tier: FallbackTier;
  flow: "blocking" | "observe-only" | "none";
  handlerTypes: HookHandlerType[];
  note?: string;
}

export interface HarnessCapabilities {
  harness: HarnessId;
  displayName: string;
  features: Record<FeatureKind, FeatureCapability>;
  hooks: Partial<Record<HookEvent, HookEventCapability>>;
}


const COMMAND_ONLY: HookHandlerType[] = ["command"];
const ALL_HANDLERS: HookHandlerType[] = ["command", "prompt", "agent"];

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

export const CLAUDE_COMPONENT_HOOK_EVENTS: readonly HookEvent[] = [
  "PreToolUse",
  "PostToolUse",
  "Stop",
];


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
    skill: {
      tier: "degrade",
      note: "No skill primitive; skill instructions folded into AGENTS.md / a prompt file.",
    },
    command: { tier: "support" },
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
    hook: { tier: "support" },
    asset: { tier: "support" },
    mcp: { tier: "support", note: "Emitted under the `mcp` key of opencode.json." },
    tool: { tier: "support", note: "Codegen'd into the plugin module." },
  },
  hooks: {
    PreToolUse: opencodeHook("tool.execute.before"),
    PostToolUse: opencodeHook("tool.execute.after"),
    SessionStart: opencodeHook("event:session.start"),
    SessionEnd: opencodeHook("event:session.end"),
    UserPromptSubmit: opencodeHook("event:message.submitted"),
    Stop: opencodeHook("event:session.idle"),
    Notification: opencodeHook("event:notification"),
  },
};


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
  hooks: {
    PreToolUse: cursorHook("onPreEdit"),
    PostToolUse: cursorHook("onPostEdit"),
    Stop: cursorHook("onStop"),
    PermissionRequest: cursorHook("onApprove"),
  },
};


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


const PI: HarnessCapabilities = {
  harness: "pi",
  displayName: "Pi",
  features: {
    instructions: { tier: "support" },
    skill: { tier: "degrade", note: "Folded into instructions." },
    command: { tier: "degrade" },
    agent: {
      tier: "unsupported-hard",
      note: "Pi has no subagent primitive; nothing meaningful to flatten to.",
    },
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


export const CAPABILITIES: Record<HarnessId, HarnessCapabilities> = {
  claude: CLAUDE,
  codex: CODEX,
  opencode: OPENCODE,
  gemini: GEMINI,
  cursor: CURSOR,
  copilot: COPILOT,
  pi: PI,
};

const DROP_HOOK: HookEventCapability = {
  tier: "drop",
  flow: "none",
  handlerTypes: [],
};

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

export function resolveHookTier(
  harness: HarnessId,
  event: HookEvent,
  handlerType: HookHandlerType,
  override?: OnUnsupported,
): { tier: FallbackTier; cap: HookEventCapability } {
  const cap = hookCapability(harness, event);
  let tier = cap.tier;
  if (
    (tier === "support" || tier === "degrade") &&
    cap.handlerTypes.length > 0 &&
    !cap.handlerTypes.includes(handlerType)
  ) {
    tier = "degrade";
  }
  return { tier: applyOverride(tier, override), cap };
}


export interface CapabilityRow {
  harness: HarnessId;
  feature: FeatureKind;
  tier: FallbackTier;
  note?: string;
}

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
