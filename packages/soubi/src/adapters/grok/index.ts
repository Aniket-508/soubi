import {
  buildMcpServerMap,
  emitAssets,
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
  collectNativeHooks,
  createAdapterContext,
  emitAgentFiles,
  emitCommandFiles,
  emitSkillFiles,
  groupedHookConfig,
} from "../shared/markdown.js";

const HARNESS = "grok" as const;

const prefixed = (root: string, path: string): string =>
  `${root.replace(/\/$/u, "")}/${path}`;

export const grokAdapter: HarnessAdapter = {
  displayName: "Grok CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();
    const root = `.grok/plugins/${plugin.config.id}`;

    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      `${root}/skills`,
      "Grok emitted the portable skill in its plugin skill tree."
    );
    emitCommandFiles(
      ctx,
      plugin,
      HARNESS,
      (command) => `${root}/skills/command-${command.name}/SKILL.md`,
      "Grok plugins expose reusable prompts as skills; the command was emitted as a user-invocable skill."
    );
    emitAgentFiles(
      ctx,
      plugin,
      HARNESS,
      (agent) => `${root}/agents/${agent.name}.md`,
      "Grok emitted the portable agent as a plugin subagent profile."
    );

    if (plugin.instructions) {
      const tier = recordUnsupported(
        ctx,
        plugin,
        HARNESS,
        "instructions",
        plugin.config.id,
        "Grok plugins do not expose always-on instructions; the guidance was emitted as a discoverable skill."
      );
      if (tier === "support" || tier === "degrade") {
        const name = `${plugin.config.id}-instructions`;
        ctx.files.push({
          contents: withFrontmatter(
            {
              description: `Apply the ${plugin.config.id} project guidance`,
              name,
            },
            plugin.instructions.text
          ),
          path: `${root}/skills/${name}/SKILL.md`,
        });
      }
    }

    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    if (hooks.length > 0) {
      ctx.files.push({
        contents: json(groupedHookConfig(hooks, { wrapper: true })),
        path: `${root}/hooks.json`,
      });
    }

    const mcpServers = buildMcpServerMap(plugin, HARNESS, { rootVar: "." });
    if (Object.keys(mcpServers).length > 0) {
      ctx.files.push({
        contents: json({ mcpServers }),
        path: `${root}/.mcp.json`,
      });
    }
    ctx.files.push(
      ...toolGlueFiles(plugin).map((file) => ({
        ...file,
        path: prefixed(root, file.path),
      }))
    );

    ctx.files = [
      ...ctx.files,
      {
        contents: json({
          ...(plugin.agents.length > 0 ? { agents: "./agents/" } : {}),
          description: plugin.config.description,
          ...(hooks.length > 0 ? { hooks: "./hooks.json" } : {}),
          ...(Object.keys(mcpServers).length > 0
            ? { mcpServers: "./.mcp.json" }
            : {}),
          name: plugin.config.id,
          ...(plugin.skills.length > 0 ||
          plugin.commands.length > 0 ||
          plugin.instructions
            ? { skills: "./skills/" }
            : {}),
          version: plugin.config.version ?? "0.0.0",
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

export default grokAdapter;
