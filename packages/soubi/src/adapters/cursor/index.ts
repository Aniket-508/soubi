import {
  buildMcpServerMap,
  emitAssets,
  emitPluginAssets,
  json,
  mcpServerDocument,
  replacePluginRoot,
  toolGlueFiles,
  withFrontmatter,
} from "../../core/index.js";
import type {
  EmitResult,
  HarnessAdapter,
  PortablePlugin,
} from "../../core/index.js";
import { manifestOverrides, pluginManifest } from "../shared/manifest.js";
import {
  appendFoldedGuidance,
  collectNativeHooks,
  createAdapterContext,
  emitAgentFiles,
  emitSkillFiles,
} from "../shared/markdown.js";

const HARNESS = "cursor" as const;
const PLUGIN_ROOT = `\${CURSOR_PLUGIN_ROOT}`;

type Ctx = ReturnType<typeof createAdapterContext>;

const emitManifest = (ctx: Ctx, plugin: PortablePlugin): void => {
  ctx.files.push({
    contents: json(pluginManifest(plugin, HARNESS)),
    path: ".cursor-plugin/plugin.json",
  });
};

const emitInstructions = (ctx: Ctx, plugin: PortablePlugin): void => {
  if (!plugin.instructions && ctx.foldedGuidance.length === 0) {
    return;
  }
  const body = appendFoldedGuidance(
    ctx,
    plugin.instructions?.text ?? ""
  ).trim();
  ctx.files.push({
    contents: withFrontmatter(
      {
        alwaysApply: true,
        description:
          plugin.instructions?.frontmatter.description ??
          plugin.config.description ??
          plugin.config.id,
        ...plugin.instructions?.frontmatter,
      },
      body
    ),
    path: `rules/${plugin.config.id}.mdc`,
  });
};

const emitCommands = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const command of plugin.commands) {
    const override = command.harness?.cursor;
    const path = `commands/${command.name}.md`;
    ctx.files.push({
      contents: withFrontmatter(
        {
          ...(command.description ? { description: command.description } : {}),
          ...(command.argumentHint
            ? { "argument-hint": command.argumentHint }
            : {}),
          ...(command.allowedTools
            ? { "allowed-tools": command.allowedTools.join(" ") }
            : {}),
          ...(override?.model ? { model: override.model } : {}),
          ...command.frontmatter,
        },
        command.instructions
      ),
      path,
    });
    emitAssets(ctx.files, command.assets, path.replace(/\.md$/u, ".assets"));
  }
};

const emitHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  const hooks = collectNativeHooks(ctx, plugin, HARNESS);
  const byEvent: Record<string, unknown[]> = {};
  for (const hook of hooks) {
    if (!hook.command) {
      continue;
    }
    const entries = byEvent[hook.event] ?? [];
    entries.push({
      command: replacePluginRoot(hook.command, PLUGIN_ROOT),
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
    });
    byEvent[hook.event] = entries;
  }
  if (Object.keys(byEvent).length === 0) {
    return;
  }
  const override = manifestOverrides(plugin, HARNESS);
  ctx.files.push({
    contents: json({ hooks: byEvent, version: 1 }),
    path:
      typeof override.hooks === "string"
        ? override.hooks.replace(/^\.\//u, "")
        : "hooks/hooks.json",
  });
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, {
    includeStdioType:
      plugin.config.harnessDefaults?.cursor?.includeStdioType === true,
    rootVar: PLUGIN_ROOT,
  });
  if (Object.keys(servers).length > 0) {
    const override = manifestOverrides(plugin, HARNESS);
    const defaults = plugin.config.harnessDefaults?.cursor;
    const configuredMcpPath = defaults?.mcpPath;
    let mcpPath = "mcp.json";
    if (typeof override.mcpServers === "string") {
      mcpPath = override.mcpServers.replace(/^\.\//u, "");
    } else if (typeof configuredMcpPath === "string") {
      mcpPath = configuredMcpPath;
    }
    ctx.files.push({
      contents: json(
        mcpServerDocument(servers, defaults?.mcpWrapper, "mcpServers")
      ),
      path: mcpPath,
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const cursorAdapter: HarnessAdapter = {
  displayName: "Cursor",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();

    emitManifest(ctx, plugin);
    emitSkillFiles(
      ctx,
      plugin,
      HARNESS,
      "skills",
      "Cursor could not emit this Agent Skill."
    );
    emitCommands(ctx, plugin);
    emitAgentFiles(
      ctx,
      plugin,
      HARNESS,
      (agent) => `agents/${agent.name}.md`,
      "Cursor could not emit this subagent."
    );
    emitHooks(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitInstructions(ctx, plugin);
    emitPluginAssets(ctx.files, plugin);

    return ctx;
  },
  id: HARNESS,
};

export default cursorAdapter;
