import { applyOverride, featureCapability } from "./capabilities.js";
import { failHard, warnDegrade, warnDrop } from "./diagnostics.js";
import { resolveHookCommand } from "./types.js";
import type {
  AssetFile,
  BuildFailure,
  BuildWarning,
  FallbackTier,
  FeatureKind,
  HarnessId,
  HookDefinition,
  OnUnsupported,
  OutputFile,
  PortablePlugin,
} from "./types.js";

export interface EmitContext {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
}

export const json = function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
};

export const compact = function compact(
  value: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  );
};

export const emitAssets = function emitAssets(
  files: OutputFile[],
  assets: AssetFile[],
  prefix = ""
): void {
  for (const asset of assets) {
    files.push({
      contents: asset.contents,
      path: prefix
        ? `${prefix.replace(/\/$/u, "")}/${asset.relativePath}`
        : asset.relativePath,
      ...(asset.executable ? { executable: true } : {}),
    });
  }
};

export const emitPluginAssets = function emitPluginAssets(
  files: OutputFile[],
  plugin: PortablePlugin
): void {
  emitAssets(files, plugin.assets);
};

export const effectiveTier = function effectiveTier(
  plugin: PortablePlugin,
  harness: HarnessId,
  feature: FeatureKind,
  override?: OnUnsupported
): FallbackTier {
  const fallback = plugin.config.harnessDefaults?.[harness]?.onUnsupported;
  return applyOverride(
    featureCapability(harness, feature).tier,
    override ?? fallback
  );
};

export const recordUnsupported = function recordUnsupported(
  ctx: EmitContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string,
  override?: OnUnsupported
): FallbackTier {
  const tier = effectiveTier(plugin, harness, feature, override);
  if (tier === "unsupported-hard") {
    ctx.failures.push(failHard(harness, feature, subject, message));
  } else if (tier === "degrade") {
    ctx.warnings.push(warnDegrade(harness, feature, subject, message));
  } else if (tier === "drop") {
    ctx.warnings.push(warnDrop(harness, feature, subject, message));
  }
  return tier;
};

const tomlBasic = function tomlBasic(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n")
    .replaceAll("\t", "\\t");
};

export const codexAgentToml = function codexAgentToml(fields: {
  name: string;
  description?: string;
  model?: string;
  developerInstructions: string;
}): string {
  const lines = [
    `name = "${tomlBasic(fields.name)}"`,
    `description = "${tomlBasic(fields.description ?? fields.name)}"`,
  ];
  if (fields.model) {
    lines.push(`model = "${tomlBasic(fields.model)}"`);
  }
  const body = fields.developerInstructions
    .replaceAll("\\", "\\\\")
    .replaceAll('"""', '\\"\\"\\"')
    .trimEnd();
  lines.push(`developer_instructions = """\n${body}\n"""`);
  return `${lines.join("\n")}\n`;
};

export const geminiCommandToml = function geminiCommandToml(fields: {
  description?: string;
  prompt: string;
}): string {
  const lines: string[] = [];
  if (fields.description) {
    lines.push(`description = "${tomlBasic(fields.description)}"`);
  }
  const body = fields.prompt
    .replaceAll("\\", "\\\\")
    .replaceAll('"""', '\\"\\"\\"')
    .trimEnd();
  lines.push(`prompt = """\n${body}\n"""`);
  return `${lines.join("\n")}\n`;
};

export const rewriteArgsToGemini = function rewriteArgsToGemini(
  body: string
): string {
  return body.replaceAll(/(?<![\\\w$])\$ARGUMENTS\b/gu, "{{args}}");
};

export const hasPositionalArgs = function hasPositionalArgs(
  body: string
): boolean {
  return /(?<![\\\w$])\$[1-9]\d*\b/u.test(body);
};

export const rewriteArgsToZeroBased = function rewriteArgsToZeroBased(
  body: string
): string {
  return body.replaceAll(
    /(?<![\\\w$])\$(?<position>[1-9]\d*)\b/gu,
    (_match, position: string) =>
      `$ARGUMENTS[${Math.trunc(Number(position)) - 1}]`
  );
};

export const managedInstructionMarkers = function managedInstructionMarkers(
  pluginId: string
): {
  start: string;
  end: string;
} {
  return {
    end: `<!-- soubi:${pluginId} END -->`,
    start: `<!-- soubi:${pluginId} START (managed — edit the plugin source, not this file) -->`,
  };
};

export const managedInstructions = function managedInstructions(
  pluginId: string,
  instructions: string
): string {
  const markers = managedInstructionMarkers(pluginId);
  return [markers.start, instructions.trim(), markers.end, ""].join("\n");
};

export const applyHookOverride = function applyHookOverride(
  hook: HookDefinition,
  harness: HarnessId
): HookDefinition {
  const override = hook.harness?.[harness];
  if (!override) {
    return hook;
  }
  return {
    ...hook,
    event: override.event ?? hook.event,
    matcher:
      override.matcher === null
        ? undefined
        : (override.matcher ?? hook.matcher),
  };
};

export const describeHookHandler = function describeHookHandler(
  hook: HookDefinition
): string {
  switch (hook.handler.type) {
    case "command": {
      return `run \`${resolveHookCommand(hook.handler.command, "unix")}\``;
    }
    case "prompt": {
      const prompt = hook.handler.prompt.replaceAll(/\s+/gu, " ").trim();
      return `apply the guidance: "${prompt.slice(0, 160)}"`;
    }
    case "agent": {
      return `delegate to the "${hook.handler.agent}" role`;
    }
    case "function": {
      return "run the function handler";
    }
    default: {
      return "handle the event";
    }
  }
};
