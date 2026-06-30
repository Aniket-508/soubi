/**
 * Soubi authoring runtime.
 *
 * These helpers are what plugin authors import in their `*.ts` definition files.
 * They are deliberately thin: each `define*` returns a tagged spec object that
 * the core router normalizes (resolving files, collecting assets, defaulting
 * names). The tag (`kind`) lets the router validate that, say, a file in
 * `agents/` actually exports an agent.
 */

import type {
  AgentSpec,
  CommandSpec,
  FileRef,
  HookSpec,
  PluginConfig,
  SkillSpec,
  ToolSpec,
} from "@soubi/core";

/**
 * Reference a file on disk for use as instructions, resolved relative to the
 * defining file. Closes ap-sdk gap #1 (inline-string-only instructions):
 *
 *   defineSkill({ instructions: file("./skills/diff-review.md") })
 *
 * (The zero-wiring `skills/<name>/SKILL.md` convention in the router is the
 * other, preferred half of that fix.)
 */
export function file(filePath: string): FileRef {
  return { __soubiFileRef: true, path: filePath };
}

export function definePlugin(config: PluginConfig): PluginConfig {
  if (!config.id) throw new Error("definePlugin requires an `id`.");
  return config;
}

/** Alias used in `plugin.config.ts`. */
export const defineConfig = definePlugin;

export function defineSkill(spec: Omit<SkillSpec, "kind">): SkillSpec {
  return { kind: "skill", ...spec };
}

export function defineCommand(spec: Omit<CommandSpec, "kind">): CommandSpec {
  return { kind: "command", ...spec };
}

export function defineAgent(spec: Omit<AgentSpec, "kind">): AgentSpec {
  return { kind: "agent", ...spec };
}

export function defineHook(spec: Omit<HookSpec, "kind">): HookSpec {
  return { kind: "hook", ...spec };
}

export function defineTool(spec: Omit<ToolSpec, "kind">): ToolSpec {
  return { kind: "tool", ...spec };
}

/** Convenience for a `tools.ts` that exports several tools. */
export function defineTools(
  specs: Array<Omit<ToolSpec, "kind">>,
): ToolSpec[] {
  return specs.map((s) => ({ kind: "tool", ...s }));
}

export type {
  AgentSpec,
  CommandSpec,
  HookSpec,
  PluginConfig,
  SkillSpec,
  ToolSpec,
} from "@soubi/core";
