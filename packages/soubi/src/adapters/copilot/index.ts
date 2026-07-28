import {
  applyHookOverride,
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  failHard,
  hookCapability,
  json,
  managedInstructions,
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

const HARNESS = "copilot" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    const dir = `.github/skills/${skill.name}`;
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
    const override = command.harness?.copilot;
    ctx.files.push({
      contents: withFrontmatter(
        {
          ...(override?.agent ? { agent: override.agent } : {}),
          ...(command.argumentHint
            ? { "argument-hint": command.argumentHint }
            : {}),
          ...(command.description ? { description: command.description } : {}),
          ...(override?.model ? { model: override.model } : {}),
          ...command.frontmatter,
        },
        command.instructions
      ),
      path: `.github/prompts/${command.name}.prompt.md`,
    });
    emitAssets(
      ctx.files,
      command.assets,
      `.github/prompts/${command.name}.assets`
    );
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
          "File-pattern gating was folded into the custom-agent instructions."
        )
      );
    }
    const model = agent.harness?.copilot?.model ?? agent.model;
    ctx.files.push({
      contents: withFrontmatter(
        {
          description: agent.description ?? agent.name,
          ...(model ? { model } : {}),
          name: agent.name,
          ...(agent.allowedTools ? { tools: agent.allowedTools } : {}),
          ...agent.frontmatter,
        },
        body
      ),
      path: `.github/agents/${agent.name}.agent.md`,
    });
    emitAssets(ctx.files, agent.assets, `.github/agents/${agent.name}.assets`);
  }
};

const hookEntry = (hook: HookDefinition): Record<string, unknown> => {
  if (hook.handler.type !== "command") {
    return {};
  }
  const { command } = hook.handler;
  return {
    command: resolveHookCommand(command, "unix"),
    type: "command",
    ...(typeof command === "object" && command.powershell
      ? { windows: command.powershell }
      : {}),
    ...(hook.handler.timeoutMs
      ? { timeout: Math.ceil(hook.handler.timeoutMs / 1000) }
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
      hook.onUnsupported ??
        plugin.config.harnessDefaults?.copilot?.onUnsupported
    );

    if (hook.scopeAgent) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Copilot cannot scope this hook to "${hook.scopeAgent}"; intent was folded into copilot-instructions.md.`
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
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by GitHub Copilot.`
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
          `Event "${hook.event}" has no Copilot representation; dropped.`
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
          `Copilot hooks execute commands, not "${hook.handler.type}" handlers; intent was folded into instructions.`
        )
      );
      ctx.foldedGuidance.push(
        `On ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (hook.matcher) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          "Copilot hooks have no matcher slot; inspect tool_name inside the command instead."
        )
      );
    }
    if (hook.handler.async) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          "Copilot has no native async hook flag; the hook is emitted synchronously."
        )
      );
    }
    const event = cap.nativeName ?? hook.event;
    const entries = byEvent[event] ?? [];
    entries.push(hookEntry(hook));
    byEvent[event] = entries;
  }
  if (Object.keys(byEvent).length > 0) {
    ctx.files.push({
      contents: json({ hooks: byEvent, version: 1 }),
      path: ".github/copilot/hooks.json",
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
      path: ".github/copilot-instructions.md",
    });
  }
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, {
    rootVar: String.raw`\${workspaceFolder}`,
  });
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json({ servers }),
      path: ".vscode/mcp.json",
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const copilotAdapter: HarnessAdapter = {
  displayName: "GitHub Copilot",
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

export default copilotAdapter;
