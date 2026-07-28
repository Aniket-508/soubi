import {
  applyHookOverride,
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  failHard,
  geminiCommandToml,
  hasPositionalArgs,
  hookCapability,
  json,
  managedInstructions,
  resolveHookCommand,
  resolveHookTier,
  rewriteArgsToGemini,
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

const HARNESS = "gemini" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    if (skill.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "skill",
          skill.name,
          "Gemini Agent Skills do not recognize allowed-tools; the field was omitted."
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
    if (hasPositionalArgs(command.instructions)) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "command",
          command.name,
          "Gemini commands support {{args}} but not positional $1/$2 tokens; positional tokens were left literal."
        )
      );
    }
    ctx.files.push({
      contents: geminiCommandToml({
        description: command.description,
        prompt: rewriteArgsToGemini(command.instructions),
      }),
      path: `commands/${command.name}.toml`,
    });
    emitAssets(ctx.files, command.assets, `commands/${command.name}.assets`);
  }
};

const emitAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    let { instructions: body } = agent;
    if (agent.filePatterns?.length) {
      body = `Engage this agent only for files matching: ${agent.filePatterns.join(", ")}.\n\n${body}`;
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          "File-pattern gating was folded into the agent prompt."
        )
      );
    }
    const override = agent.harness?.gemini;
    ctx.files.push({
      contents: withFrontmatter(
        {
          description: agent.description ?? agent.name,
          ...(override?.maxTurns ? { max_turns: override.maxTurns } : {}),
          ...((override?.model ?? agent.model)
            ? { model: override?.model ?? agent.model }
            : {}),
          name: agent.name,
          ...(override?.temperature === undefined
            ? {}
            : { temperature: override.temperature }),
          ...(agent.allowedTools ? { tools: agent.allowedTools } : {}),
          ...agent.frontmatter,
        },
        body
      ),
      path: `agents/${agent.name}.md`,
    });
    emitAssets(ctx.files, agent.assets, `agents/${agent.name}.assets`);
  }
};

const hookEntry = (hook: HookDefinition): Record<string, unknown> => {
  if (hook.handler.type !== "command") {
    return {};
  }
  return {
    command: resolveHookCommand(hook.handler.command, "unix"),
    type: "command",
    ...(hook.handler.timeoutMs ? { timeout: hook.handler.timeoutMs } : {}),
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
      hook.onUnsupported ?? plugin.config.harnessDefaults?.gemini?.onUnsupported
    );
    if (hook.scopeAgent) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Gemini cannot scope this portable hook to "${hook.scopeAgent}"; its intent was folded into GEMINI.md.`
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
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by Gemini CLI.`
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
          `Event "${hook.event}" has no Gemini CLI representation; dropped.`
        )
      );
      continue;
    }
    if (hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Gemini hooks execute commands, not "${hook.handler.type}" handlers; intent was folded into GEMINI.md.`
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
          "Gemini has no portable async hook flag; the hook is emitted synchronously."
        )
      );
    }
    if (tier === "degrade") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          cap.note ?? `Event "${hook.event}" is observe-only on Gemini CLI.`
        )
      );
    }
    const event = cap.nativeName ?? hook.event;
    const groups = byEvent[event] ?? [];
    groups.push({
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
      hooks: [hookEntry(hook)],
    });
    byEvent[event] = groups;
  }
  if (Object.keys(byEvent).length > 0) {
    ctx.files.push({
      contents: json({ hooks: byEvent }),
      path: "hooks/hooks.json",
    });
  }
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
      path: "GEMINI.md",
    });
  }
};

const emitManifestMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, {
    rootVar: String.raw`\${extensionPath}`,
  });
  ctx.files.push(
    {
      contents: json({
        ...(plugin.config.author ? { author: plugin.config.author } : {}),
        ...(plugin.instructions ? { contextFileName: "GEMINI.md" } : {}),
        description: plugin.config.description,
        ...(Object.keys(servers).length > 0 ? { mcpServers: servers } : {}),
        name: plugin.config.id,
        version: plugin.config.version ?? "0.0.0",
      }),
      path: "gemini-extension.json",
    },
    ...toolGlueFiles(plugin)
  );
};

export const geminiAdapter: HarnessAdapter = {
  displayName: "Gemini CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      failures: [],
      files: [],
      foldedGuidance: [],
      warnings: [],
    };

    emitSkills(ctx, plugin);
    emitCommands(ctx, plugin);
    emitAgents(ctx, plugin);
    emitHooks(ctx, plugin);
    emitInstructions(ctx, plugin);
    emitManifestMcpAndTools(ctx, plugin);
    emitPluginAssets(ctx.files, plugin);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default geminiAdapter;
