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

const claudeHook = (
  nativeName: string,
  handlerTypes: HookHandlerType[] = COMMAND_ONLY
): HookEventCapability => ({
  flow: "blocking",
  handlerTypes,
  nativeName,
  tier: "support",
});

const CLAUDE: HarnessCapabilities = {
  displayName: "Claude Code",
  features: {
    agent: { tier: "support" },
    asset: { tier: "support" },
    command: { tier: "support" },
    hook: { tier: "support" },
    instructions: { tier: "support" },
    mcp: { note: "Emitted into .mcp.json.", tier: "support" },
    skill: { tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server registered in .mcp.json.",
      tier: "support",
    },
  },
  harness: "claude",
  hooks: {
    ConfigChange: claudeHook("ConfigChange"),
    CwdChanged: claudeHook("CwdChanged"),
    Elicitation: claudeHook("Elicitation"),
    ElicitationResult: claudeHook("ElicitationResult"),
    FileChanged: claudeHook("FileChanged"),
    InstructionsLoaded: claudeHook("InstructionsLoaded"),
    MessageDisplay: claudeHook("MessageDisplay"),
    Notification: claudeHook("Notification"),
    PermissionDenied: claudeHook("PermissionDenied"),
    PermissionRequest: claudeHook("PermissionRequest"),
    PostCompact: claudeHook("PostCompact"),
    PostToolBatch: claudeHook("PostToolBatch"),
    PostToolUse: claudeHook("PostToolUse"),
    PostToolUseFailure: claudeHook("PostToolUseFailure"),
    PreCompact: claudeHook("PreCompact"),
    PreToolUse: claudeHook("PreToolUse"),
    SessionEnd: claudeHook("SessionEnd"),
    SessionStart: claudeHook("SessionStart"),
    Setup: claudeHook("Setup"),
    Stop: claudeHook("Stop"),
    StopFailure: claudeHook("StopFailure"),
    SubagentStart: claudeHook("SubagentStart"),
    SubagentStop: claudeHook("SubagentStop"),
    TaskCompleted: claudeHook("TaskCompleted"),
    TaskCreated: claudeHook("TaskCreated"),
    TeammateIdle: claudeHook("TeammateIdle"),
    UserPromptExpansion: claudeHook("UserPromptExpansion"),
    UserPromptSubmit: claudeHook("UserPromptSubmit"),
    WorktreeCreate: claudeHook("WorktreeCreate"),
    WorktreeRemove: claudeHook("WorktreeRemove"),
  },
};

export const CLAUDE_COMPONENT_HOOK_EVENTS: readonly HookEvent[] = [
  "PreToolUse",
  "PostToolUse",
  "Stop",
];

const codexHook = (nativeName: string): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  note: "Codex executes only command-type handlers; prompt/agent handlers are parsed then skipped.",
  tier: "support",
});

const CODEX: HarnessCapabilities = {
  displayName: "Codex CLI",
  features: {
    agent: { note: "Emitted as a TOML agent definition.", tier: "support" },
    asset: { tier: "support" },
    command: { tier: "support" },
    hook: { tier: "support" },
    instructions: { tier: "support" },
    mcp: {
      note: "Emitted as the direct map in a plugin-root .mcp.json.",
      tier: "support",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server registered in .mcp.json.",
      tier: "support",
    },
  },
  harness: "codex",
  hooks: {
    PostToolUse: codexHook("PostToolUse"),
    PreToolUse: codexHook("PreToolUse"),
    SessionStart: codexHook("SessionStart"),
    Stop: codexHook("Stop"),
    UserPromptSubmit: codexHook("UserPromptSubmit"),
  },
};

const opencodeHook = (
  nativeName: string,
  handlerTypes: HookHandlerType[] = ["command", "function"]
): HookEventCapability => ({
  flow: "blocking",
  handlerTypes,
  nativeName,
  tier: "support",
});

const OPENCODE: HarnessCapabilities = {
  displayName: "OpenCode",
  features: {
    agent: { tier: "support" },
    asset: { tier: "support" },
    command: { tier: "support" },
    hook: { tier: "support" },
    instructions: { tier: "support" },
    mcp: {
      note: "Emitted under the `mcp` key of opencode.json.",
      tier: "support",
    },
    skill: { tier: "support" },
    tool: { note: "Codegen'd into the plugin module.", tier: "support" },
  },
  harness: "opencode",
  hooks: {
    Notification: opencodeHook("event:notification"),
    PostToolUse: opencodeHook("tool.execute.after"),
    PreToolUse: opencodeHook("tool.execute.before"),
    SessionEnd: opencodeHook("event:session.end"),
    SessionStart: opencodeHook("event:session.start"),
    Stop: opencodeHook("event:session.idle"),
    UserPromptSubmit: opencodeHook("event:message.submitted"),
  },
};

const GEMINI: HarnessCapabilities = {
  displayName: "Gemini CLI",
  features: {
    agent: { note: "Emitted as a Markdown subagent.", tier: "support" },
    asset: { tier: "support" },
    command: { tier: "support" },
    hook: { tier: "support" },
    instructions: { tier: "support" },
    mcp: {
      note: "Emitted in gemini-extension.json under mcpServers.",
      tier: "support",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "gemini",
  hooks: {
    PostToolBatch: {
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      nativeName: "AfterStreamChunk",
      note: "Observability-only: continue/decision are ignored.",
      tier: "degrade",
    },
    PostToolUse: {
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
      nativeName: "AfterTool",
      tier: "support",
    },
    PreCompact: {
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      nativeName: "BeforeCompaction",
      note: "Observability-only: continue/decision are ignored; can observe, not block.",
      tier: "degrade",
    },
    PreToolUse: {
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
      nativeName: "BeforeTool",
      tier: "support",
    },
    SessionStart: {
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
      nativeName: "SessionStart",
      tier: "support",
    },
    Stop: {
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
      nativeName: "Stop",
      tier: "support",
    },
    UserPromptSubmit: {
      flow: "blocking",
      handlerTypes: COMMAND_ONLY,
      nativeName: "UserPromptSubmit",
      tier: "support",
    },
  },
};

const CURSOR: HarnessCapabilities = {
  displayName: "Cursor",
  features: {
    agent: {
      note: "Cursor has no portable subagent primitive; dropped.",
      tier: "drop",
    },
    asset: { tier: "support" },
    command: {
      note: "Emitted as .cursor/commands/<name>.md.",
      tier: "support",
    },
    hook: {
      note: "Cursor's hook event model has no safe portable mapping.",
      tier: "drop",
    },
    instructions: { tier: "support" },
    mcp: { note: "Emitted into .cursor/mcp.json.", tier: "support" },
    skill: {
      note: "Cursor has no Agent Skills-compatible surface; dropped.",
      tier: "drop",
    },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "cursor",
  hooks: {},
};

const copilotHook = (nativeName: string): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const COPILOT: HarnessCapabilities = {
  displayName: "GitHub Copilot",
  features: {
    agent: { note: "Emitted as a custom agent.", tier: "support" },
    asset: { tier: "support" },
    command: { note: "Emitted as a prompt file.", tier: "support" },
    hook: { tier: "support" },
    instructions: { tier: "support" },
    mcp: { note: "Emitted into .vscode/mcp.json.", tier: "support" },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "copilot",
  hooks: {
    PostToolUse: copilotHook("PostToolUse"),
    PreToolUse: copilotHook("PreToolUse"),
    SessionStart: copilotHook("SessionStart"),
    Stop: copilotHook("Stop"),
    UserPromptSubmit: copilotHook("UserPromptSubmit"),
  },
};

const WINDSURF: HarnessCapabilities = {
  displayName: "Windsurf",
  features: {
    agent: {
      note: "Windsurf has no subagent primitive; dropped.",
      tier: "drop",
    },
    asset: { tier: "support" },
    command: {
      note: "Emitted as a Windsurf workflow.",
      tier: "support",
    },
    hook: {
      note: "Windsurf has no declarative portable lifecycle hooks.",
      tier: "drop",
    },
    instructions: { tier: "support" },
    mcp: {
      note: "Emitted into mcp_config.json; native install is global-only.",
      tier: "support",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "windsurf",
  hooks: {},
};

const PI: HarnessCapabilities = {
  displayName: "Pi",
  features: {
    agent: {
      note: "Pi has no subagent primitive; the agent is dropped with a warning.",
      tier: "drop",
    },
    asset: { tier: "support" },
    command: { note: "Emitted as a Pi prompt template.", tier: "support" },
    hook: { note: "Codegen'd as a TypeScript extension.", tier: "support" },
    instructions: { tier: "support" },
    mcp: {
      note: "Pi has no MCP client surface; MCP servers are dropped.",
      tier: "drop",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: { note: "Codegen'd as a TypeScript extension.", tier: "support" },
  },
  harness: "pi",
  hooks: {
    PostToolUse: {
      flow: "blocking",
      handlerTypes: ["command", "function"],
      nativeName: "extension:afterTool",
      tier: "support",
    },
    PreToolUse: {
      flow: "blocking",
      handlerTypes: ["command", "function"],
      nativeName: "extension:beforeTool",
      tier: "support",
    },
  },
};

export const CAPABILITIES: Record<HarnessId, HarnessCapabilities> = {
  claude: CLAUDE,
  codex: CODEX,
  copilot: COPILOT,
  cursor: CURSOR,
  gemini: GEMINI,
  opencode: OPENCODE,
  pi: PI,
  windsurf: WINDSURF,
};

const DROP_HOOK: HookEventCapability = {
  flow: "none",
  handlerTypes: [],
  tier: "drop",
};

export const applyOverride = function applyOverride(
  base: FallbackTier,
  override?: OnUnsupported
): FallbackTier {
  if (!override || base === "support") {
    return base;
  }
  switch (override) {
    case "fail": {
      return "unsupported-hard";
    }
    case "drop": {
      return "drop";
    }
    case "degrade": {
      return "degrade";
    }
    default: {
      return base;
    }
  }
};

export const featureCapability = function featureCapability(
  harness: HarnessId,
  feature: FeatureKind
): FeatureCapability {
  return CAPABILITIES[harness].features[feature];
};

export const hookCapability = function hookCapability(
  harness: HarnessId,
  event: HookEvent
): HookEventCapability {
  return CAPABILITIES[harness].hooks[event] ?? DROP_HOOK;
};

export const resolveHookTier = function resolveHookTier(
  harness: HarnessId,
  event: HookEvent,
  handlerType: HookHandlerType,
  override?: OnUnsupported
): { tier: FallbackTier; cap: HookEventCapability } {
  const cap = hookCapability(harness, event);
  let { tier } = cap;
  if (
    (tier === "support" || tier === "degrade") &&
    cap.handlerTypes.length > 0 &&
    !cap.handlerTypes.includes(handlerType)
  ) {
    tier = "degrade";
  }
  return { cap, tier: applyOverride(tier, override) };
};

export interface CapabilityRow {
  harness: HarnessId;
  feature: FeatureKind;
  tier: FallbackTier;
  note?: string;
}

export const capabilityMatrix = function capabilityMatrix(): CapabilityRow[] {
  const rows: CapabilityRow[] = [];
  for (const harness of Object.keys(CAPABILITIES) as HarnessId[]) {
    const caps = CAPABILITIES[harness];
    for (const feature of Object.keys(caps.features) as FeatureKind[]) {
      const cell = caps.features[feature];
      rows.push({ feature, harness, note: cell.note, tier: cell.tier });
    }
  }
  return rows;
};
