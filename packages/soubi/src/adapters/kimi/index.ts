import {
  buildMcpServerMap,
  emitAssets,
  emitPluginAssets,
  json,
  recordUnsupported,
  toolGlueFiles,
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
  emitSkillFiles,
} from "../shared/markdown.js";

const HARNESS = "kimi" as const;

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
      "Kimi plugin manifests do not load agent directories; the agent was emitted as an invocable specialist skill.",
      agent.onUnsupported
    );
    if (tier !== "support" && tier !== "degrade") {
      continue;
    }
    const name = `agent-${agent.name}`;
    const dir = `skills/${name}`;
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

export const kimiAdapter: HarnessAdapter = {
  displayName: "Kimi Code CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      "skills",
      "Kimi emitted the portable skill in its native plugin skill tree."
    );
    emitAgentsAsSkills(ctx, plugin);
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `commands/${command.name}.md`,
      "Kimi emitted the portable command as a namespaced plugin slash command."
    );

    const nativeHooks = collectNativeHooks(ctx, plugin, HARNESS);
    const hooks = nativeHooks.map((hook) => ({
      command: hook.command,
      event: hook.event,
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
      ...(hook.timeoutMs ? { timeout: Math.ceil(hook.timeoutMs / 1000) } : {}),
    }));
    const mcpServers = buildMcpServerMap(plugin, HARNESS, { rootVar: "." });
    const skillInstructions =
      plugin.instructions || ctx.foldedGuidance.length > 0
        ? appendFoldedGuidance(
            ctx,
            plugin.instructions?.text ??
              "Apply the installed plugin's specialist guidance."
          )
        : undefined;

    ctx.files.push({
      contents: json({
        ...(plugin.config.author ? { author: plugin.config.author } : {}),
        ...(plugin.commands.length > 0 ? { commands: "./commands/" } : {}),
        description: plugin.config.description,
        ...(hooks.length > 0 ? { hooks } : {}),
        ...(Object.keys(mcpServers).length > 0 ? { mcpServers } : {}),
        name: plugin.config.id,
        ...(plugin.skills.length > 0 || plugin.agents.length > 0
          ? { skills: "./skills/" }
          : {}),
        ...(skillInstructions ? { skillInstructions } : {}),
        version: plugin.config.version ?? "0.0.0",
      }),
      path: "kimi.plugin.json",
    });
    ctx.files = [...ctx.files, ...toolGlueFiles(plugin)];
    emitPluginAssets(ctx.files, plugin);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default kimiAdapter;
