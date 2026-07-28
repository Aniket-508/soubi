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
  OutputFile,
  PortablePlugin,
} from "../../core/index.js";

const HARNESS = "kiro" as const;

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
          "Kiro skill metadata has no portable allowed-tools field; it was omitted."
        )
      );
    }
    const dir = `.kiro/skills/${skill.name}`;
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
    if (command.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "command",
          command.name,
          "Kiro prompts do not declare tool allowlists; the field was omitted."
        )
      );
    }
    ctx.files.push({
      contents: withFrontmatter(
        {
          ...(command.argumentHint
            ? { "argument-hint": command.argumentHint }
            : {}),
          description: command.description ?? command.name,
          ...command.frontmatter,
        },
        command.instructions
      ),
      path: `.kiro/prompts/${command.name}.md`,
    });
    emitAssets(
      ctx.files,
      command.assets,
      `.kiro/prompts/${command.name}.assets`
    );
  }
};

const emitAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    let prompt = agent.instructions;
    if (agent.filePatterns?.length) {
      prompt = [
        `Only engage for files matching: ${agent.filePatterns.join(", ")}.`,
        "",
        prompt,
      ].join("\n");
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          "File-pattern gating was folded into the custom-agent prompt."
        )
      );
    }

    const override = agent.harness?.kiro;
    if (agent.model && agent.model !== "inherit" && !override?.model) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          `Generic model "${agent.model}" was omitted because Kiro custom agents require a Kiro-compatible model identifier; set harness.kiro.model to opt in explicitly.`
        )
      );
    }
    ctx.files.push({
      contents: json({
        description: agent.description ?? agent.name,
        name: agent.name,
        prompt,
        resources: [
          "file://.kiro/steering/**/*.md",
          "skill://.kiro/skills/*/SKILL.md",
        ],
        ...(agent.allowedTools ? { tools: agent.allowedTools } : {}),
        ...(override?.model ? { model: override.model } : {}),
      }),
      path: `.kiro/agents/${agent.name}.json`,
    });
    emitAssets(ctx.files, agent.assets, `.kiro/agents/${agent.name}.assets`);
  }
};

const emitHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  const entries: Record<string, unknown>[] = [];

  for (const raw of plugin.hooks) {
    const hook = applyHookOverride(raw, HARNESS);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported ?? plugin.config.harnessDefaults?.kiro?.onUnsupported
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by Kiro.`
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
          `Event "${hook.event}" has no Kiro trigger; dropped.`
        )
      );
      continue;
    }
    if (hook.scopeAgent) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Standalone Kiro hooks cannot scope to "${hook.scopeAgent}"; intent was folded into steering.`
        )
      );
      ctx.foldedGuidance.push(
        `For agent "${hook.scopeAgent}", on ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Kiro hooks execute commands, not "${hook.handler.type}" handlers; intent was folded into steering.`
        )
      );
      ctx.foldedGuidance.push(
        `On ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (tier === "degrade") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          cap.note ?? `Event "${hook.event}" is approximate on Kiro.`
        )
      );
    }
    if (hook.handler.async) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          "Kiro hooks have no portable async flag; the hook was emitted synchronously."
        )
      );
    }

    entries.push({
      action: {
        command: resolveHookCommand(hook.handler.command, "unix"),
        type: "command",
      },
      enabled: true,
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
      name: hook.id,
      ...(hook.handler.timeoutMs
        ? { timeout: Math.ceil(hook.handler.timeoutMs / 1000) }
        : {}),
      trigger: cap.nativeName ?? hook.event,
    });
  }

  if (entries.length > 0) {
    ctx.files.push({
      contents: json({ hooks: entries, version: "v1" }),
      path: `.kiro/hooks/${plugin.config.id}.json`,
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
      ["## Soubi fallbacks (auto-generated)", "", ...ctx.foldedGuidance].join(
        "\n\n"
      )
    );
  }
  if (sections.length > 0) {
    ctx.files.push({
      contents: managedInstructions(plugin.config.id, sections.join("\n\n")),
      path: `.kiro/steering/${plugin.config.id}.md`,
    });
  }
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const bundleRoot = `.kiro/soubi/${plugin.config.id}`;
  const servers = buildMcpServerMap(plugin, HARNESS, {
    rootVar: String.raw`\${workspaceFolder}/.kiro/soubi/${plugin.config.id}`,
  });
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json({ mcpServers: servers }),
      path: ".kiro/settings/mcp.json",
    });
  }
  for (const file of toolGlueFiles(plugin)) {
    ctx.files.push({ ...file, path: `${bundleRoot}/${file.path}` });
  }
};

export const kiroAdapter: HarnessAdapter = {
  displayName: "Kiro CLI",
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

export default kiroAdapter;
