import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import type {
  AgentSpec,
  CommandSpec,
  FileRef,
  HookSpec,
  McpServerConfig,
  PluginConfig,
  PluginFileInput,
  SkillSpec,
  ToolSpec,
} from "../core/index.js";

export const file = (filePath: string): FileRef => ({
  __soubiFileRef: true,
  path: filePath,
});

export const definePlugin = (config: PluginConfig): PluginConfig => {
  if (!config.id) {
    throw new Error("definePlugin requires an `id`.");
  }
  return config;
};

export const defineConfig = definePlugin;

export const defineSkill = (spec: Omit<SkillSpec, "kind">): SkillSpec => ({
  kind: "skill",
  ...spec,
});

export const defineCommand = (
  spec: Omit<CommandSpec, "kind">
): CommandSpec => ({ kind: "command", ...spec });

export const defineAgent = (spec: Omit<AgentSpec, "kind">): AgentSpec => ({
  kind: "agent",
  ...spec,
});

export const defineHook = (spec: Omit<HookSpec, "kind">): HookSpec => ({
  kind: "hook",
  ...spec,
});

export const defineTool = (spec: Omit<ToolSpec, "kind">): ToolSpec => ({
  kind: "tool",
  ...spec,
});

export const defineTools = (specs: Omit<ToolSpec, "kind">[]): ToolSpec[] =>
  specs.map((s) => ({ kind: "tool", ...s }));

export const defineMcpServers = (
  servers: Record<string, McpServerConfig>
): Record<string, McpServerConfig> => servers;

export const readText = (filePath: string): string =>
  readFileSync(path.resolve(filePath), "utf-8");

export const readTextFrom = (baseDir: string, relPath: string): string =>
  readFileSync(path.resolve(baseDir, relPath), "utf-8");

export interface ReadDirOptions {
  prefix?: string;
  exclude?: string[];
}

const isExecutable = (mode: number): boolean => {
  const perms = mode.toString(8).slice(-3);
  return [...perms].some((d) => Number(d) % 2 === 1);
};

export const readDir = (
  dir: string,
  options: ReadDirOptions = {}
): PluginFileInput[] => {
  const root = path.resolve(dir);
  const out: PluginFileInput[] = [];
  const walk = (current: string, rel: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (options.exclude?.includes(entry.name)) {
        continue;
      }
      const full = path.join(current, entry.name);
      const nextRel = rel ? path.posix.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        walk(full, nextRel);
      } else if (entry.isFile()) {
        const dest = options.prefix
          ? path.posix.join(options.prefix, nextRel)
          : nextRel;
        out.push({
          contents: readFileSync(full),
          executable: isExecutable(statSync(full).mode),
          path: dest,
        });
      }
    }
  };
  walk(root, "");
  return out;
};

export type {
  AgentSpec,
  CommandSpec,
  HookSpec,
  McpServerConfig,
  PluginConfig,
  PluginFileInput,
  SkillSpec,
  ToolSpec,
} from "../core/index.js";
