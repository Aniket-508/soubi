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

const HARNESS = "qoder" as const;

export const qoderAdapter: HarnessAdapter = {
  displayName: "Qoder CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      ".qoder/skills",
      "Qoder emitted the portable skill in its project skill directory."
    );
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `.qoder/commands/${command.name}.md`,
      "Qoder emitted the portable command in its project command directory."
    );
    emitAgentFiles(
      ctx,
      plugin,
      HARNESS,
      (agent) => `.qoder/agents/${agent.name}.md`,
      "Qoder emitted the portable agent in its project custom-agent directory."
    );

    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    if (hooks.length > 0) {
      ctx.files.push({
        contents: json(groupedHookConfig(hooks, { wrapper: true })),
        path: ".qoder/settings.json",
      });
    }

    if (plugin.instructions || ctx.foldedGuidance.length > 0) {
      ctx.files.push({
        contents: managedInstructions(
          plugin.config.id,
          appendFoldedGuidance(
            ctx,
            plugin.instructions?.text ??
              "Apply the installed Qoder project guidance."
          )
        ),
        path: "AGENTS.md",
      });
    }

    emitMcpJson(ctx, plugin, HARNESS, ".mcp.json", {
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

export default qoderAdapter;
