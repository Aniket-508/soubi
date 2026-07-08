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
} from "@soubi/core";

export function file(filePath: string): FileRef {
  return { __soubiFileRef: true, path: filePath };
}

export function definePlugin(config: PluginConfig): PluginConfig {
  if (!config.id) throw new Error("definePlugin requires an `id`.");
  return config;
}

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

export function defineTools(
  specs: Array<Omit<ToolSpec, "kind">>,
): ToolSpec[] {
  return specs.map((s) => ({ kind: "tool", ...s }));
}

export function defineMcpServers(
  servers: Record<string, McpServerConfig>,
): Record<string, McpServerConfig> {
  return servers;
}


export function readText(filePath: string): string {
  return readFileSync(path.resolve(filePath), "utf8");
}

export function readTextFrom(baseDir: string, relPath: string): string {
  return readFileSync(path.resolve(baseDir, relPath), "utf8");
}

export interface ReadDirOptions {
  prefix?: string;
  exclude?: string[];
}

export function readDir(
  dir: string,
  options: ReadDirOptions = {},
): PluginFileInput[] {
  const root = path.resolve(dir);
  const out: PluginFileInput[] = [];
  const walk = (current: string, rel: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (options.exclude?.includes(entry.name)) continue;
      const full = path.join(current, entry.name);
      const nextRel = rel ? path.posix.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        walk(full, nextRel);
      } else if (entry.isFile()) {
        const dest = options.prefix
          ? path.posix.join(options.prefix, nextRel)
          : nextRel;
        out.push({
          path: dest,
          contents: readFileSync(full),
          executable: (statSync(full).mode & 0o111) !== 0,
        });
      }
    }
  };
  walk(root, "");
  return out;
}

export type {
  AgentSpec,
  CommandSpec,
  HookSpec,
  McpServerConfig,
  PluginConfig,
  PluginFileInput,
  SkillSpec,
  ToolSpec,
} from "@soubi/core";
