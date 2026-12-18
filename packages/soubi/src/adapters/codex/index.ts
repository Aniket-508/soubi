import {
  applyHookOverride,
  buildMcpServerMap,
  codexAgentToml,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  failHard,
  hookCapability,
  json,
  managedInstructions,
  mcpServerDocument,
  resolveHookCommand,
  resolveHookTier,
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
} from "../../core/index.js";
import { pluginManifest } from "../shared/manifest.js";

const HARNESS = "codex" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const emitManifest = (ctx: Ctx, plugin: PortablePlugin): void => {
  const hasMcp =
    plugin.mcpServers.length > 0 ||
    (plugin.tools.length > 0 && Boolean(plugin.toolBundle));
  const configuredMcpPath = plugin.config.harnessDefaults?.codex?.mcpPath;
  const mcpPath =
    typeof configuredMcpPath === "string"
      ? configuredMcpPath.replace(/^\.\//u, "")
      : ".mcp.json";
  const manifest = pluginManifest(plugin, HARNESS);
  manifest.skills ??= "./skills/";
  if (hasMcp) {
    manifest.mcpServers ??= `./${mcpPath}`;
  }
  ctx.files.push({
    contents: json(manifest),
    path: ".codex-plugin/plugin.json",
  });
};

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    if (skill.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "skill",
          skill.name,
          "Codex Agent Skills do not support an allowed-tools field; the restriction was omitted."
        )
      );
    }
    const dir = `skills/${skill.name}`;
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
          ...(command.argumentHint
            ? { "argument-hint": command.argumentHint }
            : {}),
          ...command.frontmatter,
        },
        command.instructions
      ),
      path: `prompts/${command.name}.md`,
    });
    emitAssets(ctx.files, command.assets, `prompts/${command.name}.assets`);
  }
};

const emitAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    if (agent.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          "Codex agents have no per-agent tool allowlist; the restriction was omitted."
        )
      );
    }
    let { instructions } = agent;
    if (agent.filePatterns?.length) {
      instructions = `Apply this role only for files matching: ${agent.filePatterns.join(", ")}.\n\n${instructions}`;
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          "File-pattern gating was folded into developer_instructions."
        )
      );
    }
    ctx.files.push({
      contents: codexAgentToml({
        description: agent.description,
        developerInstructions: instructions,
        model: agent.harness?.codex?.model ?? agent.model,
        name: agent.name,
      }),
      path: `agents/${agent.name}.toml`,
    });
    emitAssets(ctx.files, agent.assets, `agents/${agent.name}.assets`);
  }
};

const commandHookEntry = (hook: HookDefinition): Record<string, unknown> => {
  if (hook.handler.type !== "command") {
    return {};
  }
  return {
    command: resolveHookCommand(hook.handler.command, "unix"),
    type: "command",
    ...(hook.handler.timeoutMs
      ? { timeout: Math.round(hook.handler.timeoutMs / 1000) }
      : {}),
  };
};

const emitHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  const byEvent: Record<string, unknown[]> = {};
  for (const raw of plugin.hooks) {
    const hook = applyHookOverride(raw, HARNESS);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported ?? plugin.config.harnessDefaults?.codex?.onUnsupported
    );

    if (hook.scopeAgent) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Codex cannot scope hooks to agent "${hook.scopeAgent}"; the intent was folded into AGENTS.md.`
        )
      );
      ctx.foldedGuidance.push(
        `For agent "${hook.scopeAgent}", on ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by Codex.`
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
          `Event "${hook.event}" has no Codex hook representation; dropped.`
        )
      );
      continue;
    }
    if (tier === "degrade" || hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `"${hook.event}" / "${hook.handler.type}" cannot execute natively; its intent was folded into AGENTS.md.`
        )
      );
      ctx.foldedGuidance.push(
        `On ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (hook.handler.async) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          "Codex has no native async hook flag; the hook is emitted synchronously."
        )
      );
    }
    const event = cap.nativeName ?? hook.event;
    const groups = byEvent[event] ?? [];
    groups.push({
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
      hooks: [commandHookEntry(hook)],
    });
    byEvent[event] = groups;
  }

  if (Object.keys(byEvent).length > 0) {
    ctx.files.push(
      {
        contents: json({ hooks: byEvent }),
        path: "hooks/hooks.json",
      },
      {
        contents:
          "# Codex hooks\n\nInstall `hooks.json` at `.codex/hooks.json` (or `~/.codex/hooks.json`) and enable hooks in `config.toml`:\n\n```toml\n[features]\nhooks = true\n```\n",
        path: "hooks/README.md",
      }
    );
  }
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, { rootVar: "." });
  if (Object.keys(servers).length > 0) {
    const defaults = plugin.config.harnessDefaults?.codex;
    const configuredPath = defaults?.mcpPath;
    ctx.files.push({
      contents: json(mcpServerDocument(servers, defaults?.mcpWrapper, false)),
      path:
        typeof configuredPath === "string"
          ? configuredPath.replace(/^\.\//u, "")
          : ".mcp.json",
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

const emitInstructions = (ctx: Ctx, plugin: PortablePlugin): void => {
  const sections: string[] = [];
  if (plugin.instructions) {
    sections.push(plugin.instructions.text);
  }
  if (ctx.foldedGuidance.length > 0) {
    sections.push(
      [
        "## Soubi fallbacks (auto-generated)",
        "",
        ...ctx.foldedGuidance.map((guidance) => `- ${guidance}`),
      ].join("\n")
    );
  }
  if (sections.length > 0) {
    ctx.files.push({
      contents: managedInstructions(plugin.config.id, sections.join("\n\n")),
      path: "AGENTS.md",
    });
  }
};

export const codexAdapter: HarnessAdapter = {
  displayName: "Codex CLI",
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
    emitInstructions(ctx, plugin);
    emitPluginAssets(ctx.files, plugin);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default codexAdapter;
