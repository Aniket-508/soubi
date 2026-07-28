import {
  applyHookOverride,
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  failHard,
  hookCapability,
  json,
  recordUnsupported,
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

const HARNESS = "droid" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

const emitManifest = (ctx: Ctx, plugin: PortablePlugin): void => {
  ctx.files.push({
    contents: json({
      ...(plugin.config.author
        ? { author: { name: plugin.config.author } }
        : {}),
      description:
        plugin.config.description ?? `Soubi plugin ${plugin.config.id}`,
      name: plugin.config.id,
      version: plugin.config.version ?? "0.0.0",
    }),
    path: ".factory-plugin/plugin.json",
  });
};

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    const dir = `skills/${skill.name}`;
    ctx.files.push({
      contents: withFrontmatter(
        {
          ...(skill.allowedTools
            ? { "allowed-tools": skill.allowedTools.join(", ") }
            : {}),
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
          ...(command.argumentHint
            ? { "argument-hint": command.argumentHint }
            : {}),
          description: command.description ?? command.name,
          ...(command.allowedTools
            ? { "allowed-tools": command.allowedTools.join(", ") }
            : {}),
          ...command.frontmatter,
        },
        command.instructions
      ),
      path: `commands/${command.name}.md`,
    });
    emitAssets(ctx.files, command.assets, `commands/${command.name}.assets`);
  }
};

const emitAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    let body = agent.instructions;
    if (agent.filePatterns?.length) {
      body = [
        `> Engage only for files matching: ${agent.filePatterns.join(", ")}`,
        "",
        body,
      ].join("\n");
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          "File-pattern gating was folded into the custom Droid instructions."
        )
      );
    }
    const override = agent.harness?.droid;
    ctx.files.push({
      contents: withFrontmatter(
        {
          description: agent.description ?? agent.name,
          ...((override?.model ?? agent.model)
            ? { model: override?.model ?? agent.model }
            : {}),
          name: agent.name,
          ...(agent.allowedTools ? { tools: agent.allowedTools } : {}),
          ...agent.frontmatter,
        },
        body
      ),
      path: `droids/${agent.name}.md`,
    });
    emitAssets(ctx.files, agent.assets, `droids/${agent.name}.assets`);
  }
};

const emitHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  const byEvent: Record<string, Record<string, unknown>[]> = {};

  for (const raw of plugin.hooks) {
    const hook = applyHookOverride(raw, HARNESS);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported ?? plugin.config.harnessDefaults?.droid?.onUnsupported
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by Factory Droid.`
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
          `Event "${hook.event}" has no Factory Droid representation; dropped.`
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
          `Factory plugin hooks cannot portably scope to "${hook.scopeAgent}"; intent was folded into the instruction skill.`
        )
      );
      ctx.foldedGuidance.push(
        `For Droid "${hook.scopeAgent}", on ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Factory hooks execute commands, not "${hook.handler.type}" handlers; intent was folded into the instruction skill.`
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
          "Factory plugin hooks have no portable async flag; the hook was emitted synchronously."
        )
      );
    }

    const event = cap.nativeName ?? hook.event;
    const groups = byEvent[event] ?? [];
    groups.push({
      hooks: [
        {
          command: resolveHookCommand(hook.handler.command, "unix"),
          ...(hook.handler.timeoutMs
            ? { timeout: Math.ceil(hook.handler.timeoutMs / 1000) }
            : {}),
          type: "command",
        },
      ],
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
    });
    byEvent[event] = groups;
  }

  if (Object.keys(byEvent).length > 0) {
    ctx.files.push({
      contents: json(byEvent),
      path: "hooks/hooks.json",
    });
  }
};

const emitInstructionSkill = (ctx: Ctx, plugin: PortablePlugin): void => {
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
  if (sections.length === 0) {
    return;
  }

  const tier = recordUnsupported(
    ctx,
    plugin,
    HARNESS,
    "instructions",
    plugin.config.id,
    "Factory plugins have no always-on instruction document; instructions were emitted as a model-invoked skill."
  );
  if (tier !== "support" && tier !== "degrade") {
    return;
  }

  const name = `${plugin.config.id}-instructions`;
  ctx.files.push({
    contents: withFrontmatter(
      {
        description:
          plugin.config.description ??
          `Project instructions supplied by ${plugin.config.id}`,
        name,
      },
      sections.join("\n\n")
    ),
    path: `skills/${name}/SKILL.md`,
  });
};

const emitMcpAndTools = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers = buildMcpServerMap(plugin, HARNESS, {
    rootVar: String.raw`\${DROID_PLUGIN_ROOT}`,
  });
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json({ mcpServers: servers }),
      path: "mcp.json",
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const droidAdapter: HarnessAdapter = {
  displayName: "Factory Droid",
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
    emitInstructionSkill(ctx, plugin);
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

export default droidAdapter;
