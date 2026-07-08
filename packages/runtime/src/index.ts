/**
 * Soubi authoring runtime.
 *
 * These helpers are what plugin authors import in their `*.ts` definition files.
 * They are deliberately thin: each `define*` returns a tagged spec object that
 * the core router normalizes (resolving files, collecting assets, defaulting
 * names). The tag (`kind`) lets the router validate that, say, a file in
 * `agents/` actually exports an agent.
 */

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

/**
 * Declare MCP servers to expose to the agent. Returns a record keyed by server
 * name, suitable for `mcpServers` in `plugin.config.ts` or a default export in
 * `mcp.ts`.
 */
export function defineMcpServers(
  servers: Record<string, McpServerConfig>,
): Record<string, McpServerConfig> {
  return servers;
}

/* -------------------------------------------------------------------------- */
/*  File helpers (author-time, synchronous)                                   */
/* -------------------------------------------------------------------------- */

/** Read a file's text contents (relative paths resolve to process.cwd()). */
export function readText(filePath: string): string {
  return readFileSync(path.resolve(filePath), "utf8");
}

/** Read a file's text contents relative to a base directory. */
export function readTextFrom(baseDir: string, relPath: string): string {
  return readFileSync(path.resolve(baseDir, relPath), "utf8");
}

export interface ReadDirOptions {
  /** Prefix applied to every emitted `path` (e.g. "scripts"). */
  prefix?: string;
  /** Skip files whose basename matches any of these. */
  exclude?: string[];
}

/**
 * Recursively read a directory into an array of `PluginFileInput`, preserving
 * relative paths and the executable bit. Feed the result to `files` in
 * `plugin.config.ts` to ship arbitrary extra files with every target.
 */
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
