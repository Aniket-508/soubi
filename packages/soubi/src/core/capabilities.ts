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

const cursorHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "observe-only"
): HookEventCapability => ({
  flow,
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const CURSOR: HarnessCapabilities = {
  displayName: "Cursor",
  features: {
    agent: { note: "Emitted as a Cursor subagent.", tier: "support" },
    asset: { tier: "support" },
    command: { note: "Emitted as a Cursor command.", tier: "support" },
    hook: { note: "Emitted into hooks/hooks.json.", tier: "support" },
    instructions: { note: "Emitted as a Cursor rule.", tier: "support" },
    mcp: { note: "Emitted into plugin-root mcp.json.", tier: "support" },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "cursor",
  hooks: {
    FileChanged: cursorHook("afterFileEdit"),
    PostToolUse: cursorHook("postToolUse"),
    PreCompact: cursorHook("preCompact"),
    PreToolUse: cursorHook("preToolUse", "blocking"),
    SessionEnd: cursorHook("sessionEnd"),
    SessionStart: cursorHook("sessionStart"),
    Stop: cursorHook("stop", "blocking"),
    SubagentStart: cursorHook("subagentStart"),
    SubagentStop: cursorHook("subagentStop"),
    UserPromptSubmit: cursorHook("beforeSubmitPrompt", "blocking"),
  },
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

const hermesHook = (nativeName: string): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  note: "Emitted through the Hermes Python plugin API.",
  tier: "support",
});

const HERMES: HarnessCapabilities = {
  displayName: "Hermes Agent",
  features: {
    agent: {
      note: "Hermes has no declarative reusable subagent file; emitted as an invocable bundled skill.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: {
      note: "Registered as an in-session Hermes slash command.",
      tier: "support",
    },
    hook: {
      note: "Command handlers are emitted through the Hermes plugin API.",
      tier: "support",
    },
    instructions: {
      note: "Bundled with the plugin and injected at session start.",
      tier: "support",
    },
    mcp: {
      note: "Emitted as a config.yaml merge fragment because Hermes MCP configuration is global.",
      tier: "degrade",
    },
    skill: {
      note: "Bundled in the plugin and registered through ctx.register_skill().",
      tier: "support",
    },
    tool: {
      note: "Emitted as a generated MCP stdio server in the Hermes config fragment.",
      tier: "support",
    },
  },
  harness: "hermes",
  hooks: {
    PostToolUse: hermesHook("post_tool_call"),
    PreToolUse: hermesHook("pre_tool_call"),
    SessionEnd: hermesHook("on_session_end"),
    SessionStart: hermesHook("on_session_start"),
    SubagentStart: hermesHook("subagent_start"),
    SubagentStop: hermesHook("subagent_stop"),
  },
};

const kiroHook = (
  nativeName: string,
  tier: FallbackTier = "support",
  note?: string
): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  ...(note ? { note } : {}),
  tier,
});

const KIRO: HarnessCapabilities = {
  displayName: "Kiro CLI",
  features: {
    agent: {
      note: "Emitted as a .kiro/agents JSON definition.",
      tier: "support",
    },
    asset: { tier: "support" },
    command: { note: "Emitted as a Kiro prompt.", tier: "support" },
    hook: { note: "Emitted as a Kiro v1 hook file.", tier: "support" },
    instructions: {
      note: "Emitted as a Kiro steering document.",
      tier: "support",
    },
    mcp: {
      note: "Emitted under mcpServers in .kiro/settings/mcp.json.",
      tier: "support",
    },
    skill: { note: "Emitted as a Kiro Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "kiro",
  hooks: {
    FileChanged: kiroHook(
      "PostFileSave",
      "degrade",
      "PostFileSave observes saved files rather than every filesystem change."
    ),
    PostToolUse: kiroHook("PostToolUse"),
    PreToolUse: kiroHook("PreToolUse"),
    SessionStart: kiroHook("AgentSpawn"),
    UserPromptSubmit: kiroHook("UserPromptSubmit"),
  },
};

const ampHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "blocking"
): HookEventCapability => ({
  flow,
  handlerTypes: ["command", "function"],
  nativeName,
  tier: "support",
});

const AMP: HarnessCapabilities = {
  displayName: "Amp",
  features: {
    agent: {
      note: "Codegen'd as an Amp delegation tool backed by a built-in agent handle.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: {
      note: "Codegen'd into the Amp command palette.",
      tier: "support",
    },
    hook: { note: "Codegen'd through the Amp Plugin API.", tier: "support" },
    instructions: { note: "Emitted as AGENTS.md.", tier: "support" },
    mcp: {
      note: "Emitted under amp.mcpServers in .amp/settings.json.",
      tier: "support",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: { note: "Codegen'd through amp.registerTool().", tier: "support" },
  },
  harness: "amp",
  hooks: {
    PostToolUse: ampHook("tool.result", "observe-only"),
    PostToolUseFailure: ampHook("tool.result", "observe-only"),
    PreToolUse: ampHook("tool.call"),
    SessionStart: ampHook("session.start", "observe-only"),
    Stop: ampHook("agent.end"),
    UserPromptSubmit: {
      flow: "blocking",
      handlerTypes: ["command", "function", "prompt"],
      nativeName: "agent.start",
      tier: "support",
    },
  },
};

const droidHook = (nativeName: string): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const DROID: HarnessCapabilities = {
  displayName: "Factory Droid",
  features: {
    agent: { note: "Emitted as a custom Droid.", tier: "support" },
    asset: { tier: "support" },
    command: { note: "Emitted as a Droid slash command.", tier: "support" },
    hook: { note: "Emitted as plugin hooks/hooks.json.", tier: "support" },
    instructions: {
      note: "Emitted as a plugin skill available to Droid.",
      tier: "degrade",
    },
    mcp: { note: "Emitted into the plugin-root mcp.json.", tier: "support" },
    skill: { note: "Emitted as a Droid Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "droid",
  hooks: {
    PostToolUse: droidHook("PostToolUse"),
    PreToolUse: droidHook("PreToolUse"),
    SessionStart: droidHook("SessionStart"),
    Stop: droidHook("Stop"),
    UserPromptSubmit: droidHook("UserPromptSubmit"),
  },
};

const OMP: HarnessCapabilities = {
  displayName: "OMP",
  features: {
    agent: {
      note: "OMP has no declarative subagent profile; the role is folded into AGENTS.md.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: { note: "Emitted as an OMP prompt template.", tier: "support" },
    hook: {
      note: "Codegen'd as an OMP TypeScript extension.",
      tier: "support",
    },
    instructions: { tier: "support" },
    mcp: {
      note: "OMP has no documented native MCP client surface; servers are dropped.",
      tier: "drop",
    },
    skill: { note: "Emitted as an Agent Skill.", tier: "support" },
    tool: {
      note: "Codegen'd as an OMP TypeScript extension.",
      tier: "support",
    },
  },
  harness: "omp",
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

const devinHook = (nativeName: string): HookEventCapability => ({
  flow: "blocking",
  handlerTypes: ["command", "prompt"],
  nativeName,
  tier: "support",
});

const DEVIN: HarnessCapabilities = {
  displayName: "Devin CLI",
  features: {
    agent: { note: "Emitted as a plugin custom subagent.", tier: "support" },
    asset: { tier: "support" },
    command: {
      note: "Emitted as a namespaced plugin skill because Devin plugins expose skills as slash commands.",
      tier: "degrade",
    },
    hook: { note: "Emitted as plugin-root hooks.json.", tier: "support" },
    instructions: {
      note: "Emitted as the plugin's always-on AGENTS.md rule.",
      tier: "support",
    },
    mcp: { note: "Emitted into plugin-root mcp_config.json.", tier: "support" },
    skill: { tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "devin",
  hooks: {
    PermissionRequest: devinHook("PermissionRequest"),
    PostToolUse: devinHook("PostToolUse"),
    PreToolUse: devinHook("PreToolUse"),
    SessionEnd: devinHook("SessionEnd"),
    SessionStart: devinHook("SessionStart"),
    Stop: devinHook("Stop"),
    UserPromptSubmit: devinHook("UserPromptSubmit"),
  },
};

const kimiHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "observe-only"
): HookEventCapability => ({
  flow,
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const KIMI: HarnessCapabilities = {
  displayName: "Kimi Code CLI",
  features: {
    agent: {
      note: "Plugin manifests do not load custom-agent directories; emitted as invocable specialist skills.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: {
      note: "Emitted as a namespaced plugin slash command.",
      tier: "support",
    },
    hook: { note: "Emitted inline in kimi.plugin.json.", tier: "support" },
    instructions: {
      note: "Emitted through the plugin skillInstructions field.",
      tier: "support",
    },
    mcp: { note: "Emitted inline in kimi.plugin.json.", tier: "support" },
    skill: { tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server declared by the plugin.",
      tier: "support",
    },
  },
  harness: "kimi",
  hooks: {
    Notification: kimiHook("Notification"),
    PostCompact: kimiHook("PostCompact"),
    PostToolUse: kimiHook("PostToolUse"),
    PostToolUseFailure: kimiHook("PostToolUseFailure"),
    PreCompact: kimiHook("PreCompact"),
    PreToolUse: kimiHook("PreToolUse", "blocking"),
    SessionEnd: kimiHook("SessionEnd"),
    SessionStart: kimiHook("SessionStart"),
    Stop: kimiHook("Stop", "blocking"),
    StopFailure: kimiHook("StopFailure"),
    SubagentStart: kimiHook("SubagentStart"),
    SubagentStop: kimiHook("SubagentStop"),
    UserPromptSubmit: kimiHook("UserPromptSubmit", "blocking"),
  },
};

const qoderHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "blocking"
): HookEventCapability => ({
  flow,
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const QODER: HarnessCapabilities = {
  displayName: "Qoder CLI",
  features: {
    agent: { note: "Emitted as a project custom agent.", tier: "support" },
    asset: { tier: "support" },
    command: { note: "Emitted as a project command.", tier: "support" },
    hook: { note: "Emitted into .qoder/settings.json.", tier: "support" },
    instructions: { note: "Emitted as project AGENTS.md.", tier: "support" },
    mcp: { note: "Emitted into project .mcp.json.", tier: "support" },
    skill: { note: "Emitted as a project Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "qoder",
  hooks: {
    PostToolUse: qoderHook("PostToolUse", "observe-only"),
    PostToolUseFailure: qoderHook("PostToolUseFailure", "observe-only"),
    PreToolUse: qoderHook("PreToolUse"),
    SessionEnd: qoderHook("SessionEnd", "observe-only"),
    SessionStart: qoderHook("SessionStart"),
    Stop: qoderHook("Stop"),
    SubagentStart: qoderHook("SubagentStart", "observe-only"),
    UserPromptSubmit: qoderHook("UserPromptSubmit"),
  },
};

const KILO: HarnessCapabilities = {
  ...OPENCODE,
  displayName: "Kilo Code CLI",
  harness: "kilo",
};

const mastraHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "observe-only"
): HookEventCapability => ({
  flow,
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const MASTRACODE: HarnessCapabilities = {
  displayName: "MastraCode",
  features: {
    agent: {
      note: "Custom subagents require programmatic createMastraCode() configuration; emitted as specialist skills.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: { note: "Emitted as a project slash command.", tier: "support" },
    hook: { note: "Emitted into .mastracode/hooks.json.", tier: "support" },
    instructions: { note: "Emitted as project AGENTS.md.", tier: "support" },
    mcp: { note: "Emitted into .mastracode/mcp.json.", tier: "support" },
    skill: { note: "Emitted as a project Agent Skill.", tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "mastracode",
  hooks: {
    Notification: mastraHook("Notification"),
    PermissionRequest: mastraHook("PermissionRequest"),
    PostToolUse: mastraHook("PostToolUse"),
    PreToolUse: mastraHook("PreToolUse", "blocking"),
    SessionEnd: mastraHook("SessionEnd"),
    SessionStart: mastraHook("SessionStart"),
    Stop: mastraHook("Stop", "blocking"),
    SubagentStart: mastraHook("SubagentStart"),
    SubagentStop: mastraHook("SubagentEnd"),
    UserPromptSubmit: mastraHook("UserPromptSubmit", "blocking"),
  },
};

const grokHook = (
  nativeName: string,
  flow: "blocking" | "observe-only" = "observe-only"
): HookEventCapability => ({
  flow,
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const GROK: HarnessCapabilities = {
  displayName: "Grok CLI",
  features: {
    agent: { note: "Emitted as a plugin subagent profile.", tier: "support" },
    asset: { tier: "support" },
    command: {
      note: "Grok plugins have no separate prompt-command component; emitted as a user-invocable skill.",
      tier: "degrade",
    },
    hook: { note: "Emitted as a trusted plugin hook file.", tier: "support" },
    instructions: {
      note: "Plugin-scoped always-on instructions are emitted as a discoverable instruction skill.",
      tier: "degrade",
    },
    mcp: { note: "Emitted as plugin-root .mcp.json.", tier: "support" },
    skill: { tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "grok",
  hooks: {
    Notification: grokHook("Notification"),
    PermissionDenied: grokHook("PermissionDenied"),
    PostCompact: grokHook("PostCompact"),
    PostToolUse: grokHook("PostToolUse"),
    PostToolUseFailure: grokHook("PostToolUseFailure"),
    PreCompact: grokHook("PreCompact"),
    PreToolUse: grokHook("PreToolUse", "blocking"),
    SessionEnd: grokHook("SessionEnd"),
    SessionStart: grokHook("SessionStart"),
    Stop: grokHook("Stop"),
    StopFailure: grokHook("StopFailure"),
    SubagentStart: grokHook("SubagentStart"),
    SubagentStop: grokHook("SubagentStop"),
    UserPromptSubmit: grokHook("UserPromptSubmit"),
  },
};

const antigravityHook = (nativeName: string): HookEventCapability => ({
  flow: nativeName === "PreToolUse" ? "blocking" : "observe-only",
  handlerTypes: COMMAND_ONLY,
  nativeName,
  tier: "support",
});

const ANTIGRAVITY: HarnessCapabilities = {
  displayName: "Antigravity CLI",
  features: {
    agent: {
      note: "Emitted into the workspace custom-agent directory alongside the plugin.",
      tier: "support",
    },
    asset: { tier: "support" },
    command: {
      note: "Antigravity plugins do not declare commands; emitted as user-invocable skills.",
      tier: "degrade",
    },
    hook: { note: "Emitted into plugin-root hooks.json.", tier: "support" },
    instructions: { note: "Emitted as a plugin rule.", tier: "support" },
    mcp: { note: "Emitted into plugin-root mcp_config.json.", tier: "support" },
    skill: { tier: "support" },
    tool: {
      note: "Emitted as a generated MCP stdio server.",
      tier: "support",
    },
  },
  harness: "antigravity",
  hooks: {
    PostToolUse: antigravityHook("PostToolUse"),
    PreToolUse: antigravityHook("PreToolUse"),
    Stop: antigravityHook("Stop"),
    UserPromptSubmit: {
      ...antigravityHook("PreInvocation"),
      note: "PreInvocation runs before a model call rather than immediately on raw prompt submission.",
      tier: "degrade",
    },
  },
};

const MAKI: HarnessCapabilities = {
  displayName: "Maki",
  features: {
    agent: {
      note: "Codegen'd as a delegation tool backed by maki.agent.session().",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: {
      note: "Registered through maki.api.register_command().",
      tier: "support",
    },
    hook: {
      note: "Mapped to Maki autocmds where a turn/session event exists.",
      tier: "degrade",
    },
    instructions: {
      note: "Injected through maki.api.register_prompt_hint().",
      tier: "support",
    },
    mcp: { note: "Emitted into Maki's mcp.toml format.", tier: "support" },
    skill: {
      note: "Registered as a prompt-producing slash command.",
      tier: "degrade",
    },
    tool: { note: "Codegen'd as a native Lua plugin tool.", tier: "support" },
  },
  harness: "maki",
  hooks: {
    Stop: {
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      nativeName: "TurnEnd",
      note: "TurnEnd observes completion and cannot prevent it.",
      tier: "degrade",
    },
    StopFailure: {
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      nativeName: "TurnError",
      tier: "support",
    },
    UserPromptSubmit: {
      flow: "observe-only",
      handlerTypes: COMMAND_ONLY,
      nativeName: "TurnStart",
      note: "TurnStart observes the accepted turn and cannot rewrite the submitted prompt.",
      tier: "degrade",
    },
  },
};

const HERDR: HarnessCapabilities = {
  displayName: "Herdr",
  features: {
    agent: {
      note: "Herdr orchestrates agent panes but does not consume reusable subagent definitions; emitted as a readable action.",
      tier: "degrade",
    },
    asset: { tier: "support" },
    command: {
      note: "Emitted as a Herdr action that renders the portable prompt.",
      tier: "degrade",
    },
    hook: {
      note: "Soubi agent lifecycle events do not map safely to Herdr's multiplexer events.",
      tier: "drop",
    },
    instructions: {
      note: "Emitted as a Herdr action that renders the instruction document.",
      tier: "degrade",
    },
    mcp: {
      note: "Herdr is not an MCP client; servers are dropped.",
      tier: "drop",
    },
    skill: {
      note: "Emitted as a Herdr action that renders the skill instructions.",
      tier: "degrade",
    },
    tool: {
      note: "Herdr actions are not model-callable tools; tools are dropped.",
      tier: "drop",
    },
  },
  harness: "herdr",
  hooks: {},
};

export const CAPABILITIES: Record<HarnessId, HarnessCapabilities> = {
  amp: AMP,
  antigravity: ANTIGRAVITY,
  claude: CLAUDE,
  codex: CODEX,
  copilot: COPILOT,
  cursor: CURSOR,
  devin: DEVIN,
  droid: DROID,
  gemini: GEMINI,
  grok: GROK,
  herdr: HERDR,
  hermes: HERMES,
  kilo: KILO,
  kimi: KIMI,
  kiro: KIRO,
  maki: MAKI,
  mastracode: MASTRACODE,
  omp: OMP,
  opencode: OPENCODE,
  pi: PI,
  qoder: QODER,
  windsurf: WINDSURF,
};

const DROP_HOOK: HookEventCapability = {
  flow: "none",
  handlerTypes: [],
  tier: "drop",
};

export const applyOverride = (
  base: FallbackTier,
  override?: OnUnsupported
): FallbackTier => {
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

export const featureCapability = (
  harness: HarnessId,
  feature: FeatureKind
): FeatureCapability => CAPABILITIES[harness].features[feature];

export const hookCapability = (
  harness: HarnessId,
  event: HookEvent
): HookEventCapability => CAPABILITIES[harness].hooks[event] ?? DROP_HOOK;

export const resolveHookTier = (
  harness: HarnessId,
  event: HookEvent,
  handlerType: HookHandlerType,
  override?: OnUnsupported
): { tier: FallbackTier; cap: HookEventCapability } => {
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

export const capabilityMatrix = (): CapabilityRow[] => {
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
