import {
  emitAssets,
  emitPluginAssets,
  json,
  managedInstructions,
  recordUnsupported,
  withFrontmatter,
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
  emitCommandFiles,
  emitMcpJson,
  emitSkillFiles,
  flatHookConfig,
} from "../shared/markdown.js";

const HARNESS = "mastracode" as const;

const emitAgentsAsSkills = (
  ctx: ReturnType<typeof createAdapterContext>,
  plugin: PortablePlugin
): void => {
  for (const agent of plugin.agents) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "agent",
      agent.name,
      "MastraCode project configuration cannot declaratively register subagents; the agent was emitted as an invocable specialist skill.",
      agent.onUnsupported
    );
    if (tier !== "support" && tier !== "degrade") {
      continue;
    }
    const name = `agent-${agent.name}`;
    const dir = `.mastracode/skills/${name}`;
    ctx.files.push({
      contents: withFrontmatter(
        {
          description: agent.description ?? `Delegate to ${agent.name}`,
          name,
        },
        [
          `Act as the "${agent.name}" specialist for this task.`,
          "",
          agent.instructions,
        ].join("\n")
      ),
      path: `${dir}/SKILL.md`,
    });
    emitAssets(ctx.files, agent.assets, dir);
  }
};

export const mastracodeAdapter: HarnessAdapter = {
  displayName: "MastraCode",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      ".mastracode/skills",
      "MastraCode emitted the portable skill in its project skill directory."
    );
    emitAgentsAsSkills(ctx, plugin);
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `.mastracode/commands/${command.name}.md`,
      "MastraCode emitted the portable command in its project command directory."
    );

    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    if (hooks.length > 0) {
      ctx.files.push({
        contents: json(flatHookConfig(hooks)),
        path: ".mastracode/hooks.json",
      });
    }

    if (plugin.instructions || ctx.foldedGuidance.length > 0) {
      ctx.files.push({
        contents: managedInstructions(
          plugin.config.id,
          appendFoldedGuidance(
            ctx,
            plugin.instructions?.text ??
              "Apply the installed MastraCode project guidance."
          )
        ),
        path: "AGENTS.md",
      });
    }
    emitMcpJson(ctx, plugin, HARNESS, ".mastracode/mcp.json", {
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

export default mastracodeAdapter;
