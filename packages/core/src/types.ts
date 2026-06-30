/**
 * Soubi core type model.
 *
 * Everything an author writes in a plugin folder is normalized into the
 * `PortablePlugin` shape defined here. Harness adapters consume `PortablePlugin`
 * and emit native artifacts. Nothing in this file depends on any specific
 * harness — the harness-specific knowledge lives in `capabilities.ts` and in
 * each adapter package.
 */

/** The coding-agent harnesses Soubi can compile to. */
export type HarnessId =
  | "claude"
  | "codex"
  | "gemini"
  | "opencode"
  | "cursor"
  | "copilot"
  | "pi";

export const ALL_HARNESSES: readonly HarnessId[] = [
  "claude",
  "codex",
  "gemini",
  "opencode",
  "cursor",
  "copilot",
  "pi",
] as const;

/** The portable feature kinds a plugin can contain. */
export type FeatureKind =
  | "instructions"
  | "skill"
  | "command"
  | "agent"
  | "hook"
  | "tool"
  | "asset";

/**
 * The resolved disposition of a (feature × harness) pair.
 *
 * - `support`          full, lossless native representation.
 * - `degrade`          a lossy-but-functional fallback is applied automatically
 *                      (e.g. fold an unsupported hook's intent into instructions,
 *                      flatten a subagent into a skill section, emit an
 *                      observability-only hook that can observe but not block).
 * - `drop`             no representation exists; omit the artifact, emit a
 *                      warning, keep building everything else.
 * - `unsupported-hard` the feature is load-bearing and cannot be faked; the
 *                      whole target is excluded from the build for this plugin
 *                      with a named reason.
 */
export type FallbackTier = "support" | "degrade" | "drop" | "unsupported-hard";

/**
 * Author-facing override knob. Only the author knows whether a given feature is
 * cosmetic or load-bearing for *their* plugin, so they can override the
 * adapter's default tier per skill/hook/agent.
 *
 * - `drop`    → force tier `drop`
 * - `degrade` → force tier `degrade` (error if the adapter has no degrade path)
 * - `fail`    → force tier `unsupported-hard` (exclude the target)
 */
export type OnUnsupported = "drop" | "degrade" | "fail";

/* -------------------------------------------------------------------------- */
/*  Hook events (canonical vocabulary)                                        */
/* -------------------------------------------------------------------------- */

/**
 * The canonical, portable hook-event vocabulary. It is a superset modeled on
 * Claude Code's surface (the richest) so that no information is lost on the way
 * in. Each harness adapter maps these onto its own native event names (or
 * declares them unsupported) in `capabilities.ts`.
 *
 * NOTE: harness hook surfaces change frequently. The mappings in
 * `capabilities.ts` are "verified-as-of" snapshots and should be reconfirmed
 * against official docs before each release.
 */
export type HookEvent =
  // session
  | "SessionStart"
  | "Setup"
  | "SessionEnd"
  // prompt
  | "UserPromptSubmit"
  | "UserPromptExpansion"
  // turn
  | "Stop"
  | "StopFailure"
  // tool
  | "PreToolUse"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "PostToolBatch"
  | "PermissionRequest"
  | "PermissionDenied"
  // subagent
  | "SubagentStart"
  | "SubagentStop"
  | "TeammateIdle"
  | "TaskCreated"
  | "TaskCompleted"
  // environment
  | "FileChanged"
  | "CwdChanged"
  | "ConfigChange"
  | "InstructionsLoaded"
  | "WorktreeCreate"
  | "WorktreeRemove"
  // notification
  | "Notification"
  | "MessageDisplay"
  // compaction / elicitation
  | "PreCompact"
  | "PostCompact"
  | "Elicitation"
  | "ElicitationResult";

/**
 * Hook handler "type" — what actually runs when the event fires. This matters
 * because some harnesses support a strict subset (e.g. Codex CLI supports
 * `command` handlers but parses-then-skips `prompt` and `agent` handlers).
 */
export type HookHandlerType = "command" | "prompt" | "agent" | "function";

export type HookHandler =
  /** Run a shell command. The most portable handler type. */
  | { type: "command"; command: string; timeoutMs?: number }
  /** Inject a prompt / instruction into the model. */
  | { type: "prompt"; prompt: string }
  /** Delegate to a named subagent. */
  | { type: "agent"; agent: string }
  /**
   * A function handler, expressed as a portable JS/TS source string. Used by
   * codegen targets (OpenCode, Pi) which register hooks as functions. The body
   * receives `(input, context)` and may return flow-control fields.
   */
  | { type: "function"; jsSource: string };

/* -------------------------------------------------------------------------- */
/*  Portable feature definitions                                              */
/* -------------------------------------------------------------------------- */

/** A reference to a file on disk, resolved relative to the plugin root. */
export interface FileRef {
  readonly __soubiFileRef: true;
  /** Path as authored (relative to the file that declared it). */
  path: string;
}

/** Instructions can be inline text or a file reference. */
export type InstructionsInput = string | FileRef;

export interface AssetFile {
  /** Path of the asset relative to the plugin root (e.g. "skills/x/ref.json"). */
  sourcePath: string;
  /** Suggested path relative to the owning feature's output dir. */
  relativePath: string;
  /** Raw bytes, read eagerly by the router. */
  contents: Buffer;
}

export interface InstructionsDoc {
  kind: "instructions";
  /** Stable id (usually "AGENTS" or the file basename). */
  id: string;
  /** Resolved instruction text. */
  text: string;
  /** Open frontmatter passthrough. */
  frontmatter: Record<string, unknown>;
  /** Where this came from (for diagnostics). */
  sourcePath?: string;
}

export interface SkillDefinition {
  kind: "skill";
  /** Skill name (folder name by convention). */
  name: string;
  description?: string;
  /** Allowed tools, mapped to each harness's own field name. */
  allowedTools?: string[];
  /** Resolved instruction text (from SKILL.md body or inline). */
  instructions: string;
  /**
   * Open / custom frontmatter fields, merged into each target's emitted
   * frontmatter. Escape hatch for harness-specific or newly-added fields the
   * SDK schema doesn't model yet.
   */
  frontmatter: Record<string, unknown>;
  /** Pass-through asset files shipped alongside the skill. */
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  sourcePath?: string;
}

export interface CommandDefinition {
  kind: "command";
  name: string;
  description?: string;
  /** Slash-command argument hint, where supported. */
  argumentHint?: string;
  allowedTools?: string[];
  /** Resolved command body / prompt template. */
  instructions: string;
  frontmatter: Record<string, unknown>;
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  sourcePath?: string;
}

export interface SubagentDefinition {
  kind: "agent";
  name: string;
  description?: string;
  /** Model hint (e.g. "sonnet", "inherit"). */
  model?: string;
  allowedTools?: string[];
  /**
   * File-pattern gates: this specialist should only engage for matching files.
   * (alp-river-style file-pattern-gated reviewers.)
   */
  filePatterns?: string[];
  /** Component-level hooks scoped to this subagent. */
  hooks?: HookDefinition[];
  instructions: string;
  frontmatter: Record<string, unknown>;
  assets: AssetFile[];
  onUnsupported?: OnUnsupported;
  sourcePath?: string;
}

export interface HookDefinition {
  kind: "hook";
  /** Stable id (file basename or explicit). */
  id: string;
  event: HookEvent;
  handler: HookHandler;
  /** Tool-name / path matcher, where the event supports matchers. */
  matcher?: string;
  description?: string;
  onUnsupported?: OnUnsupported;
  /** If set, this hook is scoped to a single subagent (component-level). */
  scopeAgent?: string;
  sourcePath?: string;
}

export interface ToolDefinition {
  kind: "tool";
  name: string;
  description?: string;
  /** JSON-schema-ish parameter description, harness-agnostic. */
  parameters?: Record<string, unknown>;
  /** Portable JS/TS source for the tool's execute function (for codegen). */
  jsSource?: string;
  onUnsupported?: OnUnsupported;
  sourcePath?: string;
}

/* -------------------------------------------------------------------------- */
/*  Plugin-level config + the assembled PortablePlugin                        */
/* -------------------------------------------------------------------------- */

export interface PluginConfig {
  id: string;
  description?: string;
  version?: string;
  author?: string;
  /** Marketplace metadata, passed through to harnesses that have a registry. */
  marketplace?: Record<string, unknown>;
  /** Which harnesses to build by default when none are specified on the CLI. */
  harnesses?: HarnessId[];
  /** Global per-harness defaults (e.g. default onUnsupported policy). */
  harnessDefaults?: Partial<Record<HarnessId, HarnessDefaults>>;
  /** Plugin-wide assets copied into every target. */
  assets?: string[];
}

export interface HarnessDefaults {
  /** Default fallback override for every feature on this harness. */
  onUnsupported?: OnUnsupported;
  /** Arbitrary harness-specific knobs. */
  [key: string]: unknown;
}

export interface PortablePlugin {
  config: PluginConfig;
  /** Top-level instructions (AGENTS.md by convention), if present. */
  instructions?: InstructionsDoc;
  skills: SkillDefinition[];
  commands: CommandDefinition[];
  agents: SubagentDefinition[];
  hooks: HookDefinition[];
  tools: ToolDefinition[];
  /** Plugin-wide pass-through assets. */
  assets: AssetFile[];
  /** Absolute path to the plugin root on disk. */
  rootDir: string;
}

/* -------------------------------------------------------------------------- */
/*  Compiler output model                                                     */
/* -------------------------------------------------------------------------- */

export interface OutputFile {
  /** Path relative to the harness output root (e.g. "skills/x/SKILL.md"). */
  path: string;
  contents: string | Buffer;
  /** Whether to mark executable on write (for codegen scripts). */
  executable?: boolean;
}

export type DiagnosticSeverity = "warning" | "failure";

export interface BuildWarning {
  severity: "warning";
  harness: HarnessId;
  feature: FeatureKind;
  /** Name/id of the offending feature. */
  subject: string;
  /** Resolved tier that produced this warning (drop or degrade). */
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
  /** unsupported-hard exclusions: their presence excludes the whole target. */
  failures: BuildFailure[];
}

/** The contract every harness adapter implements. */
export interface HarnessAdapter {
  id: HarnessId;
  /** Human-readable name. */
  displayName: string;
  emit(plugin: PortablePlugin): EmitResult;
}

/* -------------------------------------------------------------------------- */
/*  Author-facing "spec" inputs (what define* helpers return)                 */
/*                                                                            */
/*  These are the loose shapes authors write. The router normalizes them into */
/*  the fully-resolved *Definition shapes above (reading files, collecting    */
/*  assets, defaulting names from filenames).                                 */
/* -------------------------------------------------------------------------- */

export interface CommandSpec {
  kind: "command";
  name?: string;
  description?: string;
  argumentHint?: string;
  allowedTools?: string[];
  instructions: InstructionsInput;
  frontmatter?: Record<string, unknown>;
  /** Extra asset paths (relative to the defining file's directory). */
  assets?: string[];
  onUnsupported?: OnUnsupported;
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
}

export interface ToolSpec {
  kind: "tool";
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  jsSource?: string;
  onUnsupported?: OnUnsupported;
}

export type AnySpec =
  | CommandSpec
  | SkillSpec
  | AgentSpec
  | HookSpec
  | ToolSpec;

/* -------------------------------------------------------------------------- */
/*  Guards / helpers                                                          */
/* -------------------------------------------------------------------------- */

export function isFileRef(value: unknown): value is FileRef {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as FileRef).__soubiFileRef === true
  );
}
