import type {
  AgentSpec,
  AssetFile,
  CommandDefinition,
  CommandSpec,
  HookDefinition,
  HookSpec,
  SkillDefinition,
  SkillSpec,
  SubagentDefinition,
} from "../core/types.js";

export const sourceName = (fileName: string): string =>
  fileName.replace(/\.[^.]+$/u, "");

export const toStringArray = (value: unknown): string[] | undefined => {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return undefined;
};

export interface KnownFrontmatter {
  description?: string;
  allowedTools?: string[];
  onUnsupported?: "drop" | "degrade" | "fail";
  rest: Record<string, unknown>;
}

export const splitKnownFrontmatter = (
  frontmatter: Record<string, unknown>
): KnownFrontmatter => {
  const {
    _name,
    description,
    "allowed-tools": kebabAllowedTools,
    allowedTools,
    onUnsupported,
    ...rest
  } = frontmatter;
  return {
    allowedTools: toStringArray(allowedTools ?? kebabAllowedTools),
    description: typeof description === "string" ? description : undefined,
    onUnsupported:
      onUnsupported === "drop" ||
      onUnsupported === "degrade" ||
      onUnsupported === "fail"
        ? onUnsupported
        : undefined,
    rest,
  };
};

export const normalizeHook = (
  spec: HookSpec,
  fileName: string,
  sourcePath: string
): HookDefinition => ({
  description: spec.description,
  event: spec.event,
  handler: spec.handler,
  harness: spec.harness,
  id: spec.id ?? sourceName(fileName),
  kind: "hook",
  matcher: spec.matcher,
  onUnsupported: spec.onUnsupported,
  scopeAgent: spec.scopeAgent,
  sourcePath,
});

const normalizeScopedHook = (
  spec: HookSpec,
  sourcePath: string
): HookDefinition => ({
  description: spec.description,
  event: spec.event,
  handler: spec.handler,
  harness: spec.harness,
  id: spec.id ?? spec.event,
  kind: "hook",
  matcher: spec.matcher,
  onUnsupported: spec.onUnsupported,
  scopeAgent: spec.scopeAgent,
  sourcePath,
});

export const normalizeCommand = (
  spec: CommandSpec,
  fileName: string,
  sourcePath: string,
  instructions: string,
  assets: AssetFile[]
): CommandDefinition => ({
  allowedTools: spec.allowedTools,
  argumentHint: spec.argumentHint,
  assets,
  description: spec.description,
  frontmatter: spec.frontmatter ?? {},
  harness: spec.harness,
  instructions,
  kind: "command",
  name: spec.name ?? sourceName(fileName),
  onUnsupported: spec.onUnsupported,
  sourcePath,
});

export const normalizeSkill = (
  spec: SkillSpec,
  name: string,
  sourcePath: string,
  instructions: string,
  assets: AssetFile[]
): SkillDefinition => ({
  allowedTools: spec.allowedTools,
  assets,
  description: spec.description,
  frontmatter: spec.frontmatter ?? {},
  instructions,
  kind: "skill",
  name,
  onUnsupported: spec.onUnsupported,
  sourcePath,
});

export const normalizeAgent = (
  spec: AgentSpec,
  name: string,
  sourcePath: string,
  instructions: string,
  assets: AssetFile[]
): SubagentDefinition => ({
  allowedTools: spec.allowedTools,
  assets,
  description: spec.description,
  filePatterns: spec.filePatterns,
  frontmatter: spec.frontmatter ?? {},
  harness: spec.harness,
  hooks: (spec.hooks ?? []).map((hook) =>
    normalizeScopedHook(hook, sourcePath)
  ),
  instructions,
  kind: "agent",
  model: spec.model,
  name,
  onUnsupported: spec.onUnsupported,
  sourcePath,
});
