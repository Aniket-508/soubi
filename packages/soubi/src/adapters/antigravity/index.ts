import {
  buildMcpServerMap,
  emitAssets,
  json,
  toolGlueFiles,
} from "../../core/index.js";
import type {
  EmitResult,
  HarnessAdapter,
  PortablePlugin,
} from "../../core/index.js";
import {
  collectNativeHooks,
  createAdapterContext,
  emitAgentFiles,
  emitCommandFiles,
  emitInstructionFile,
  emitSkillFiles,
} from "../shared/markdown.js";
import type { NativeHook } from "../shared/markdown.js";

const HARNESS = "antigravity" as const;

const renderHooks = (pluginId: string, hooks: NativeHook[]): unknown => {
  const events: Record<string, unknown[]> = {};
  for (const hook of hooks) {
    const handler = {
      command: hook.command,
      ...(hook.timeoutMs === undefined
        ? {}
        : { timeout: Math.ceil(hook.timeoutMs / 1000) }),
      type: "command",
    };
    const entries = events[hook.event] ?? [];
    if (hook.event === "PreToolUse" || hook.event === "PostToolUse") {
      entries.push({
        hooks: [handler],
        ...(hook.matcher ? { matcher: hook.matcher } : {}),
      });
    } else {
      entries.push(handler);
    }
    events[hook.event] = entries;
  }
  return { [pluginId]: events };
};

export const antigravityAdapter: HarnessAdapter = {
  displayName: "Antigravity CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();
    const root = `.agents/plugins/${plugin.config.id}`;

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      `${root}/skills`,
      "Antigravity emitted the portable skill in its plugin skill tree."
    );
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `${root}/skills/command-${command.name}/SKILL.md`,
      "Antigravity plugins expose user-invocable guidance as skills; the command was emitted as a skill."
    );
    emitAgentFiles(
      ctx,
      plugin,
      HARNESS,
      (agent) => `.agents/agents/${agent.name}.md`,
      "Antigravity emitted the portable agent in its workspace custom-agent directory."
    );
    emitInstructionFile(
      ctx,
      plugin,
      HARNESS,
      `${root}/rules/${plugin.config.id}.md`,
      "Antigravity emitted the portable instructions as a plugin rule."
    );

    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    if (hooks.length > 0) {
      ctx.files.push({
        contents: json(renderHooks(plugin.config.id, hooks)),
        path: `${root}/hooks.json`,
      });
    }

    const mcpServers = buildMcpServerMap(plugin, HARNESS, { rootVar: "." });
    if (Object.keys(mcpServers).length > 0) {
      ctx.files.push({
        contents: json({ mcpServers }),
        path: `${root}/mcp_config.json`,
      });
    }
    ctx.files.push(
      ...toolGlueFiles(plugin).map((file) => ({
        ...file,
        path: `${root}/${file.path}`,
      }))
    );

    ctx.files = [
      ...ctx.files,
      {
        contents: json({
          name: plugin.config.id,
        }),
        path: `${root}/plugin.json`,
      },
    ];
    emitAssets(ctx.files, plugin.assets, root);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default antigravityAdapter;
