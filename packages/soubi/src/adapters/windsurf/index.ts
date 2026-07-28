import {
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  json,
  managedInstructions,
  recordUnsupported,
  toolGlueFiles,
  withFrontmatter,
} from "../../core/index.js";
import type {
  BuildFailure,
  BuildWarning,
  EmitResult,
  HarnessAdapter,
  OutputFile,
  PortablePlugin,
} from "../../core/index.js";

const HARNESS = "windsurf" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    const dir = `.windsurf/skills/${skill.name}`;
    ctx.files.push({
      contents: withFrontmatter(
        {
          description: skill.description ?? skill.name,
          name: skill.name,
          ...skill.frontmatter,
        },
        skill.instructions
      ),
      path: `${dir}/SKILL.md`,
    });
    emitAssets(ctx.files, skill.assets, dir);
  }
};

const emitCommands = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const command of plugin.commands) {
    ctx.files.push({
      contents: withFrontmatter(
        {
          ...(command.description ? { description: command.description } : {}),
          ...command.frontmatter,
        },
        command.instructions
      ),
      path: `.windsurf/workflows/${command.name}.md`,
    });
    emitAssets(
      ctx.files,
      command.assets,
      `.windsurf/workflows/${command.name}.assets`
    );
  }
};

const handleUnsupportedFeatures = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "agent",
      agent.name,
      `Windsurf has no subagent primitive; agent "${agent.name}" was not emitted.`,
      agent.onUnsupported
    );
    if (tier === "degrade") {
      ctx.foldedGuidance.push(
        `## Specialist role: ${agent.name}\n\n${agent.instructions}`
      );
    }
  }
  for (const hook of plugin.hooks) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "hook",
      hook.id,
      `Windsurf has no declarative lifecycle hook for "${hook.event}"; hook "${hook.id}" was not emitted.`,
      hook.onUnsupported
    );
    if (tier === "degrade") {
      ctx.foldedGuidance.push(
        `On ${hook.event}, ${describeHookHandler(hook)}.`
      );
    }
  }
};

const emitInstructions = (ctx: Ctx, plugin: PortablePlugin): void => {
  const sections: string[] = [];
  if (plugin.instructions) {
    sections.push(plugin.instructions.text);
  }
  if (ctx.foldedGuidance.length > 0) {
    sections.push(
      ["## Soubi fallbacks (auto-generated)", "", ...ctx.foldedGuidance].join(
        "\n\n"
      )
    );
  }
  if (sections.length > 0) {
    ctx.files.push({
      contents: managedInstructions(plugin.config.id, sections.join("\n\n")),
      path: "AGENTS.md",
    });
  }
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, {
    rootVar: String.raw`\${workspaceFolder}`,
  });
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json({ mcpServers: servers }),
      path: "mcp_config.json",
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const windsurfAdapter: HarnessAdapter = {
  displayName: "Windsurf",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      failures: [],
      files: [],
      foldedGuidance: [],
      warnings: [],
    };

    emitSkills(ctx, plugin);
    emitCommands(ctx, plugin);
    handleUnsupportedFeatures(ctx, plugin);
    emitInstructions(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitPluginAssets(ctx.files, plugin);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default windsurfAdapter;
