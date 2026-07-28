import {
  emitPluginAssets,
  json,
  managedInstructions,
} from "../../core/index.js";
import type {
  EmitResult,
  HarnessAdapter,
  PortablePlugin,
} from "../../core/index.js";
import {
  appendFoldedGuidance,
  collectNativeHooks,
  createAdapterContext,
  emitAgentFiles,
  emitCommandFiles,
  emitMcpJson,
  emitSkillFiles,
  groupedHookConfig,
} from "../shared/markdown.js";

const HARNESS = "devin" as const;

export const devinAdapter: HarnessAdapter = {
  displayName: "Devin CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();

    ctx.files.push({
      contents: json({
        ...(plugin.config.author
          ? { author: { name: plugin.config.author } }
          : {}),
        description: plugin.config.description,
        name: plugin.config.id,
        version: plugin.config.version ?? "0.0.0",
      }),
      path: ".devin-plugin/plugin.json",
    });

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      "skills",
      "Devin emitted the portable skill in its native plugin skill tree."
    );
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `skills/command-${command.name}/SKILL.md`,
      "Devin plugins expose reusable prompts through namespaced skills; the command was emitted as a skill."
    );
    emitAgentFiles(
      ctx,
      plugin,
      HARNESS,
      (agent) => `agents/${agent.name}/AGENT.md`,
      "Devin emitted the portable agent as a plugin custom subagent."
    );

    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    if (hooks.length > 0) {
      ctx.files.push({
        contents: json(groupedHookConfig(hooks)),
        path: "hooks.json",
      });
    }

    if (plugin.instructions || ctx.foldedGuidance.length > 0) {
      ctx.files.push({
        contents: managedInstructions(
          plugin.config.id,
          appendFoldedGuidance(
            ctx,
            plugin.instructions?.text ?? "Follow the installed plugin guidance."
          )
        ),
        path: "AGENTS.md",
      });
    }

    emitMcpJson(ctx, plugin, HARNESS, "mcp_config.json", {
      rootVar: ".",
      wrapper: "mcpServers",
    });
    emitPluginAssets(ctx.files, plugin);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default devinAdapter;
