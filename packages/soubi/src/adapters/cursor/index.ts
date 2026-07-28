import {
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  json,
  managedInstructions,
  recordUnsupported,
  toolGlueFiles,
} from "../../core/index.js";
import type {
  BuildFailure,
  BuildWarning,
  EmitResult,
  HarnessAdapter,
  OutputFile,
  PortablePlugin,
} from "../../core/index.js";

const HARNESS = "cursor" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const handleUnsupportedFeatures = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "skill",
      skill.name,
      `Cursor has no Agent Skills-compatible surface; skill "${skill.name}" was not emitted.`,
      skill.onUnsupported
    );
    if (tier === "degrade") {
      ctx.foldedGuidance.push(
        `## Skill: ${skill.name}\n\n${skill.instructions}`
      );
    }
  }
  for (const agent of plugin.agents) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "agent",
      agent.name,
      `Cursor has no subagent primitive; agent "${agent.name}" was not emitted.`,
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
      `Cursor's hook event model has no safe mapping for "${hook.event}"; hook "${hook.id}" was not emitted.`,
      hook.onUnsupported
    );
    if (tier === "degrade") {
      ctx.foldedGuidance.push(
        `On ${hook.event}, ${describeHookHandler(hook)}.`
      );
    }
  }
};

const emitCommands = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const command of plugin.commands) {
    ctx.files.push({
      contents: `${command.instructions.trimEnd()}\n`,
      path: `.cursor/commands/${command.name}.md`,
    });
    emitAssets(
      ctx.files,
      command.assets,
      `.cursor/commands/${command.name}.assets`
    );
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
      path: ".cursor/mcp.json",
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const cursorAdapter: HarnessAdapter = {
  displayName: "Cursor",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      failures: [],
      files: [],
      foldedGuidance: [],
      warnings: [],
    };

    handleUnsupportedFeatures(ctx, plugin);
    emitCommands(ctx, plugin);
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

export default cursorAdapter;
