import {
  applyHookOverride,
  buildMcpServers,
  CLAUDE_COMPONENT_HOOK_EVENTS,
  failHard,
  hookCapability,
  json,
  managedInstructions,
  mcpServerDocument,
  replacePluginRoot,
  resolveHookCommand,
  resolveHookTier,
  rewriteArgsToZeroBased,
  toolGlueFiles,
  warnDegrade,
  warnDrop,
  withFrontmatter,
} from "../../core/index.js";
import type {
  BuildFailure,
  BuildWarning,
  EmitResult,
  HarnessAdapter,
  HookDefinition,
  OutputFile,
  PortablePlugin,
  SubagentDefinition,
} from "../../core/index.js";
import { manifestOverrides, pluginManifest } from "../shared/manifest.js";

const HARNESS = "claude" as const;
const CLAUDE_PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const truncate = (s: string, n = 120): string => {
  const flat = s.replaceAll(/\s+/gu, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

const describeHandler = (hook: HookDefinition): string => {
  switch (hook.handler.type) {
    case "command": {
      return `run \`${resolveHookCommand(hook.handler.command, "unix")}\``;
    }
    case "prompt": {
      return `inject the guidance: "${truncate(hook.handler.prompt)}"`;
    }
    case "agent": {
      return `delegate to the "${hook.handler.agent}" subagent`;
    }
    case "function": {
      return `run the codegen'd function handler`;
    }
    default: {
      return `handle event`;
    }
  }
};

const commandHookEntry = (hook: HookDefinition): Record<string, unknown> => {
  if (hook.handler.type !== "command") {
    return { command: "", type: "command" };
  }
  return {
    command: replacePluginRoot(
      resolveHookCommand(hook.handler.command, "unix"),
      CLAUDE_PLUGIN_ROOT
    ),
    type: "command",
    ...(hook.handler.timeoutMs
      ? { timeout: Math.round(hook.handler.timeoutMs / 1000) }
      : {}),
    ...(hook.handler.async ? { async: true } : {}),
  };
};

const matcherGroup = (hook: HookDefinition): Record<string, unknown> => ({
  ...(hook.matcher ? { matcher: hook.matcher } : {}),
  hooks: [commandHookEntry(hook)],
});

const collectAgentFrontmatterHooks = (
  ctx: Ctx,
  agent: SubagentDefinition
): Record<string, unknown> | undefined => {
  const hooks = agent.hooks ?? [];
  if (hooks.length === 0) {
    return undefined;
  }
  const grouped: Record<string, unknown[]> = {};

  for (const hook of hooks) {
    if (!CLAUDE_COMPONENT_HOOK_EVENTS.includes(hook.event)) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          `${agent.name}:${hook.id}`,
          `component-level hooks only support ${CLAUDE_COMPONENT_HOOK_EVENTS.join("/")}; "${hook.event}" folded into guidance.`
        )
      );
      ctx.foldedGuidance.push(
        `Subagent "${agent.name}": on ${hook.event}, ${describeHandler(hook)}.`
      );
      continue;
    }
    if (hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          `${agent.name}:${hook.id}`,
          `only command handlers are native; "${hook.handler.type}" handler folded into guidance.`
        )
      );
      ctx.foldedGuidance.push(
        `Subagent "${agent.name}": on ${hook.event}, ${describeHandler(hook)}.`
      );
      continue;
    }
    const eventName = hook.event === "Stop" ? "SubagentStop" : hook.event;
    const entries = grouped[eventName] ?? [];
    entries.push(commandHookEntry(hook));
    grouped[eventName] = entries;
  }

  return Object.keys(grouped).length > 0 ? grouped : undefined;
};

const emitPluginAssets = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const asset of plugin.assets) {
    ctx.files.push({
      contents: asset.contents,
      path: asset.relativePath,
      ...(asset.executable ? { executable: true } : {}),
    });
  }
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const defaults = plugin.config.harnessDefaults?.claude;
  const servers = buildMcpServers(plugin, {
    includeStdioType: defaults?.includeStdioType === true,
    rootVar: CLAUDE_PLUGIN_ROOT,
  });
  if (defaults?.mcp !== "manifest" && Object.keys(servers).length > 0) {
    const configuredPath = defaults?.mcpPath;
    ctx.files.push({
      contents: json(
        mcpServerDocument(
          servers,
          defaults?.mcpWrapper as string | false | undefined,
          "mcpServers"
        )
      ),
      path:
        typeof configuredPath === "string"
          ? configuredPath.replace(/^\.\//u, "")
          : ".mcp.json",
    });
  }
  for (const file of toolGlueFiles(plugin)) {
    ctx.files.push(file);
  }
};

const emitHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  const topLevel = plugin.hooks.filter((h) => !h.scopeAgent);
  const byEvent: Record<string, unknown[]> = {};

  for (const raw of topLevel) {
    if (raw.harness?.claude?.enabled === false) {
      continue;
    }
    const hook = applyHookOverride(raw, HARNESS);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `hook "${hook.id}" (${hook.event}) marked load-bearing but unsupported on Claude Code.`
        )
      );
      continue;
    }
    if (tier === "drop") {
      ctx.warnings.push(
        warnDrop(
          HARNESS,
          "hook",
          hook.id,
          `event "${hook.event}" has no Claude Code representation; dropped.`
        )
      );
      continue;
    }
    if (tier === "degrade") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `"${hook.event}" / "${hook.handler.type}" handler folded into instructions (not natively executable).`
        )
      );
      ctx.foldedGuidance.push(
        `On ${hook.event}${hook.matcher ? ` (matching ${hook.matcher})` : ""}, ${describeHandler(hook)}.`
      );
      continue;
    }

    const eventName = cap.nativeName ?? hook.event;
    const entries = byEvent[eventName] ?? [];
    entries.push(matcherGroup(hook));
    byEvent[eventName] = entries;
  }

  if (Object.keys(byEvent).length > 0) {
    ctx.files.push({
      contents: `${JSON.stringify({ hooks: byEvent }, null, 2)}\n`,
      path: "hooks/hooks.json",
    });
  }
};

const emitAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    let body = agent.instructions;

    if (agent.filePatterns && agent.filePatterns.length > 0) {
      body =
        `> Engage this specialist only for files matching: ` +
        `${agent.filePatterns.join(", ")}\n\n${body}`;
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          `file-pattern gating [${agent.filePatterns.join(", ")}] folded into instructions (no native subagent file-gating).`
        )
      );
    }

    const override = agent.harness?.claude;
    const frontmatter: Record<string, unknown> = {
      name: agent.name,
      ...(agent.description ? { description: agent.description } : {}),
      ...((override?.model ?? agent.model)
        ? { model: override?.model ?? agent.model }
        : {}),
      ...(agent.allowedTools ? { tools: agent.allowedTools.join(", ") } : {}),
      ...agent.frontmatter,
    };

    const componentHooks = collectAgentFrontmatterHooks(ctx, agent);
    if (componentHooks) {
      frontmatter.hooks = componentHooks;
    }

    ctx.files.push({
      contents: withFrontmatter(frontmatter, body),
      path: `agents/${agent.name}.md`,
    });
  }
};

const emitCommands = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const cmd of plugin.commands) {
    const override = cmd.harness?.claude;
    const frontmatter: Record<string, unknown> = {
      ...(cmd.description ? { description: cmd.description } : {}),
      ...(cmd.argumentHint ? { "argument-hint": cmd.argumentHint } : {}),
      ...(cmd.allowedTools
        ? { "allowed-tools": cmd.allowedTools.join(" ") }
        : {}),
      ...(override?.model ? { model: override.model } : {}),
      ...cmd.frontmatter,
    };
    ctx.files.push({
      contents: withFrontmatter(
        frontmatter,
        rewriteArgsToZeroBased(cmd.instructions)
      ),
      path: `commands/${cmd.name}.md`,
    });
    for (const asset of cmd.assets) {
      ctx.files.push({
        contents: asset.contents,
        path: `commands/${cmd.name}.assets/${asset.relativePath}`,
      });
    }
  }
};

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  const claudeDefaults = plugin.config.harnessDefaults?.claude;
  const configuredPaths = claudeDefaults?.skillPaths;
  const preserveSkillMarkdown = claudeDefaults?.preserveSkillMarkdown === true;
  for (const skill of plugin.skills) {
    const frontmatter: Record<string, unknown> = {
      name: skill.name,
      ...(skill.description ? { description: skill.description } : {}),
      ...(skill.allowedTools
        ? { "allowed-tools": skill.allowedTools.join(" ") }
        : {}),
      ...skill.frontmatter,
    };
    const configuredPath = isRecord(configuredPaths)
      ? configuredPaths[skill.name]
      : undefined;
    const dir =
      typeof configuredPath === "string"
        ? configuredPath.replace(/^\.\//u, "")
        : `skills/${skill.name}`;
    ctx.files.push({
      contents:
        preserveSkillMarkdown && skill.rawSource !== undefined
          ? skill.rawSource
          : withFrontmatter(frontmatter, skill.instructions),
      path: `${dir}/SKILL.md`,
    });
    for (const asset of skill.assets) {
      ctx.files.push({
        contents: asset.contents,
        path: `${dir}/${asset.relativePath}`,
      });
    }
  }
};

const emitInstructions = (ctx: Ctx, plugin: PortablePlugin): void => {
  const parts: string[] = [];
  if (plugin.instructions) {
    parts.push(plugin.instructions.text);
  }
  if (ctx.foldedGuidance.length > 0) {
    parts.push(
      [
        "## Soubi fallbacks (auto-generated)",
        "",
        "The following behaviors could not be expressed natively on Claude Code",
        "and were folded into these instructions as manual guidance:",
        "",
        ...ctx.foldedGuidance.map((g) => `- ${g}`),
      ].join("\n")
    );
  }
  if (parts.length === 0) {
    return;
  }
  ctx.files.push({
    contents: managedInstructions(plugin.config.id, parts.join("\n\n")),
    path: "CLAUDE.md",
  });
};

const emitManifest = (ctx: Ctx, plugin: PortablePlugin): void => {
  const { config } = plugin;
  const manifestContents = config.harnessDefaults?.claude?.manifestContents;
  const manifest = pluginManifest(plugin, HARNESS);
  if (config.harnessDefaults?.claude?.mcp === "manifest") {
    manifest.mcpServers = buildMcpServers(plugin, {
      includeStdioType: config.harnessDefaults.claude.includeStdioType === true,
      rootVar: CLAUDE_PLUGIN_ROOT,
    });
  }
  Object.assign(manifest, manifestOverrides(plugin, HARNESS));
  ctx.files.push({
    contents:
      typeof manifestContents === "string" ? manifestContents : json(manifest),
    path: ".claude-plugin/plugin.json",
  });

  const marketplaceOverride = config.harnessDefaults?.claude?.marketplace;
  const marketplaceContents =
    config.harnessDefaults?.claude?.marketplaceContents;
  const owner = config.marketplace?.owner;
  if (typeof marketplaceContents === "string") {
    ctx.files.push({
      contents: marketplaceContents,
      path: ".claude-plugin/marketplace.json",
    });
  } else if (isRecord(marketplaceOverride)) {
    ctx.files.push({
      contents: json(marketplaceOverride),
      path: ".claude-plugin/marketplace.json",
    });
  } else if (owner) {
    ctx.files.push({
      contents: json({
        name: config.id,
        owner,
        plugins: [
          {
            description: config.description,
            name: config.id,
            source: config.marketplace?.source ?? ".",
          },
        ],
      }),
      path: ".claude-plugin/marketplace.json",
    });
  }
};

export const claudeAdapter: HarnessAdapter = {
  displayName: "Claude Code",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      failures: [],
      files: [],
      foldedGuidance: [],
      warnings: [],
    };

    emitManifest(ctx, plugin);
    emitSkills(ctx, plugin);
    emitCommands(ctx, plugin);
    emitAgents(ctx, plugin);
    emitHooks(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitPluginAssets(ctx, plugin);
    emitInstructions(ctx, plugin);

    return { failures: ctx.failures, files: ctx.files, warnings: ctx.warnings };
  },
  id: HARNESS,
};

export default claudeAdapter;
