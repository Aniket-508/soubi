export const ALL_HARNESSES = [
  "claude",
  "codex",
  "gemini",
  "opencode",
  "cursor",
  "copilot",
  "windsurf",
  "pi",
  "hermes",
  "kiro",
  "amp",
  "droid",
  "omp",
  "devin",
  "kimi",
  "qoder",
  "kilo",
  "mastracode",
  "grok",
  "antigravity",
  "maki",
  "herdr",
] as const;

export type HarnessId = (typeof ALL_HARNESSES)[number];

export type FeatureKind =
  | "instructions"
  | "skill"
  | "command"
  | "agent"
  | "hook"
  | "tool"
  | "mcp"
  | "asset";

export type FallbackTier = "support" | "degrade" | "drop" | "unsupported-hard";

export type OnUnsupported = "drop" | "degrade" | "fail";

export type HookEvent =
  | "SessionStart"
  | "Setup"
  | "SessionEnd"
  | "UserPromptSubmit"
  | "UserPromptExpansion"
  | "Stop"
  | "StopFailure"
  | "PreToolUse"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "PostToolBatch"
  | "PermissionRequest"
  | "PermissionDenied"
  | "SubagentStart"
  | "SubagentStop"
  | "TeammateIdle"
  | "TaskCreated"
  | "TaskCompleted"
  | "FileChanged"
  | "CwdChanged"
  | "ConfigChange"
  | "InstructionsLoaded"
  | "WorktreeCreate"
  | "WorktreeRemove"
  | "Notification"
  | "MessageDisplay"
  | "PreCompact"
  | "PostCompact"
  | "Elicitation"
  | "ElicitationResult";

export type HookHandlerType = "command" | "prompt" | "agent" | "function";

export type HookCommand = string | { unix?: string; powershell?: string };

export type HookHandler =
  | {
      type: "command";
      command: HookCommand;
      timeoutMs?: number;
      async?: boolean;
    }
  | { type: "prompt"; prompt: string }
  | { type: "agent"; agent: string }
  | { type: "function"; jsSource: string };

export const resolveHookCommand = (
  command: HookCommand,
  platform: "unix" | "powershell" = "unix"
): string => {
  if (typeof command === "string") {
    return command;
  }
  return command[platform] ?? command.unix ?? command.powershell ?? "";
};

export interface CommandHarnessOptions {
  model?: string;
  agent?: string;
  [key: string]: unknown;
}

export interface AgentHarnessOptions {
  model?: string;
  mode?: "primary" | "subagent" | "all";
  temperature?: number;
  maxTurns?: number;
  [key: string]: unknown;
}

export interface HookHarnessOptions {
  command?: HookCommand;
  enabled?: boolean;
  event?: HookEvent;
  matcher?: string | null;
  [key: string]: unknown;
}

export interface FileRef {
  readonly __soubiFileRef: true;
  path: string;
}

export type InstructionsInput = string | FileRef;

export interface AssetFile {
  sourcePath: string;
  relativePath: string;
  contents: Buffer;
  executable?: boolean;
}

export interface McpStdioServer {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  harness?: Partial<Record<HarnessId, Record<string, unknown>>>;
}

export interface McpHttpServer {
  transport: "http";
  url: string;
  headers?: Record<string, string>;
  harness?: Partial<Record<HarnessId, Record<string, unknown>>>;
}

export type McpServerConfig = McpStdioServer | McpHttpServer;

export interface McpServerDefinition {
  kind: "mcp";
  name: string;
  config: McpServerConfig;
  onUnsupported?: OnUnsupported;
  generated?: boolean;
}

export const isHttpMcpServer = (c: McpServerConfig): c is McpHttpServer =>
  (c as McpHttpServer).transport === "http";

export interface InstructionsDoc {
  kind: "instructions";
  id: string;
  text: string;
  frontmatter: Record<string, unknown>;
  sourcePath?: string;
}

export interface SkillDefinition {
  kind: "skill";
  name: string;
  description?: string;
  allowedTools?: string[];
  instructions: string;
  frontmatter: Record<string, unknown>;
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  rawSource?: string;
  sourcePath?: string;
}

export interface CommandDefinition {
  kind: "command";
  name: string;
  description?: string;
  argumentHint?: string;
  allowedTools?: string[];
  instructions: string;
  frontmatter: Record<string, unknown>;
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  harness?: Partial<Record<HarnessId, CommandHarnessOptions>>;
  sourcePath?: string;
}

export interface SubagentDefinition {
  kind: "agent";
  name: string;
  description?: string;
  model?: string;
  allowedTools?: string[];
  filePatterns?: string[];
  hooks?: HookDefinition[];
  instructions: string;
  frontmatter: Record<string, unknown>;
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  harness?: Partial<Record<HarnessId, AgentHarnessOptions>>;
  sourcePath?: string;
}

export interface HookDefinition {
  kind: "hook";
  id: string;
  event: HookEvent;
  handler: HookHandler;
  matcher?: string;
  description?: string;
  onUnsupported?: OnUnsupported;
  scopeAgent?: string;
  harness?: Partial<Record<HarnessId, HookHarnessOptions>>;
  sourcePath?: string;
}

export interface ToolDefinition {
  kind: "tool";
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  onUnsupported?: OnUnsupported;
  sourcePath?: string;
}

export interface ToolBundle {
  sourcePath: string;
  contents: string;
}

export interface PluginConfig {
  id: string;
  description?: string;
  version?: string;
  author?:
    | string
    | {
        name: string;
        email?: string;
        url?: string;
      };
  marketplace?: Record<string, unknown>;
  harnesses?: HarnessId[];
  harnessDefaults?: Partial<Record<HarnessId, HarnessDefaults>>;
  assets?: string[];
  mcpServers?: Record<string, McpServerConfig>;
  files?: PluginFileInput[];
}

export interface PluginFileInput {
  path: string;
  contents: string | Buffer;
  executable?: boolean;
}

export interface HarnessDefaults {
  onUnsupported?: OnUnsupported;
  files?: PluginFileInput[];
  manifest?: Record<string, unknown>;
  manifestContents?: string;
  mcpPath?: string;
  mcpWrapper?: string | false;
  [key: string]: unknown;
}

export interface PortablePlugin {
  config: PluginConfig;
  instructions?: InstructionsDoc;
  skills: SkillDefinition[];
  commands: CommandDefinition[];
  agents: SubagentDefinition[];
  hooks: HookDefinition[];
  tools: ToolDefinition[];
  mcpServers: McpServerDefinition[];
  toolBundle?: ToolBundle;
  assets: AssetFile[];
  rootDir: string;
}

export interface OutputFile {
  path: string;
  contents: string | Buffer;
  executable?: boolean;
}

export type DiagnosticSeverity = "warning" | "failure";

export interface BuildWarning {
  severity: "warning";
  harness: HarnessId;
  feature: FeatureKind;
  subject: string;
  tier: Exclude<FallbackTier, "support" | "unsupported-hard">;
  message: string;
}

export interface BuildFailure {
  severity: "failure";
  harness: HarnessId;
  feature: FeatureKind;
  subject: string;
  tier: "unsupported-hard";
  message: string;
}

export interface EmitResult {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
}

export interface HarnessAdapter {
  id: HarnessId;
  displayName: string;
  emit: (plugin: PortablePlugin) => EmitResult;
}

export interface CommandSpec {
  kind: "command";
  name?: string;
  description?: string;
  argumentHint?: string;
  allowedTools?: string[];
  instructions: InstructionsInput;
  frontmatter?: Record<string, unknown>;
  assets?: string[];
  onUnsupported?: OnUnsupported;
  harness?: Partial<Record<HarnessId, CommandHarnessOptions>>;
}

export interface SkillSpec {
  kind: "skill";
  name?: string;
  description?: string;
  allowedTools?: string[];
  instructions: InstructionsInput;
  frontmatter?: Record<string, unknown>;
  assets?: string[];
  onUnsupported?: OnUnsupported;
}

export interface AgentSpec {
  kind: "agent";
  name?: string;
  description?: string;
  model?: string;
  allowedTools?: string[];
  filePatterns?: string[];
  hooks?: HookSpec[];
  instructions: InstructionsInput;
  frontmatter?: Record<string, unknown>;
  assets?: string[];
  onUnsupported?: OnUnsupported;
  harness?: Partial<Record<HarnessId, AgentHarnessOptions>>;
}

export interface HookSpec {
  kind: "hook";
  id?: string;
  event: HookEvent;
  handler: HookHandler;
  matcher?: string;
  description?: string;
  onUnsupported?: OnUnsupported;
  scopeAgent?: string;
  harness?: Partial<Record<HarnessId, HookHarnessOptions>>;
}

export interface ToolSpec {
  kind: "tool";
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  execute?: (args: Record<string, unknown>, context?: unknown) => unknown;
  onUnsupported?: OnUnsupported;
}

export type AnySpec = CommandSpec | SkillSpec | AgentSpec | HookSpec | ToolSpec;

export const isFileRef = (value: unknown): value is FileRef =>
  typeof value === "object" &&
  value !== null &&
  (value as FileRef).__soubiFileRef === true;
