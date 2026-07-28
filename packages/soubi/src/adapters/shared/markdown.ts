import {
  applyHookOverride,
  buildMcpServerMap,
  describeHookHandler,
  emitAssets,
  failHard,
  hookCapability,
  json,
  managedInstructions,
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
  CommandDefinition,
  HarnessId,
  HookDefinition,
  HookHandlerType,
  OutputFile,
  PortablePlugin,
  SubagentDefinition,
} from "../../core/index.js";
import type { McpTarget } from "../../core/mcp-glue.js";

export interface AdapterContext {
  failures: BuildFailure[];
  files: OutputFile[];
  foldedGuidance: string[];
  warnings: BuildWarning[];
}

export interface NativeHook {
  command?: string;
  description?: string;
  event: string;
  id: string;
  matcher?: string;
  prompt?: string;
  timeoutMs?: number;
  type: "command" | "prompt";
}

type NativeHookHandler = Extract<
  HookDefinition["handler"],
  { type: "command" | "prompt" }
>;

const canRunNativeHookHandler = (
  handler: HookDefinition["handler"],
  supported: readonly HookHandlerType[]
): handler is NativeHookHandler =>
  (handler.type === "command" || handler.type === "prompt") &&
  supported.includes(handler.type);

export const createAdapterContext =
  function createAdapterContext(): AdapterContext {
    return {
      failures: [],
      files: [],
      foldedGuidance: [],
      warnings: [],
    };
  };

const canEmit = function canEmit(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  feature: "instructions" | "skill" | "command" | "agent",
  subject: string,
  message: string,
  override?: "drop" | "degrade" | "fail"
): boolean {
  const tier = recordUnsupported(
    ctx,
    plugin,
    harness,
    feature,
    subject,
    message,
    override
  );
  return tier === "support" || tier === "degrade";
};

export const emitInstructionFile = function emitInstructionFile(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  path: string,
  fallbackMessage: string
): void {
  if (
    !plugin.instructions ||
    !canEmit(
      ctx,
      plugin,
      harness,
      "instructions",
      plugin.config.id,
      fallbackMessage
    )
  ) {
    return;
  }
  ctx.files.push({
    contents: managedInstructions(plugin.config.id, plugin.instructions.text),
    path,
  });
};

export const emitSkillFiles = function emitSkillFiles(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  root: string,
  fallbackMessage: string
): void {
  for (const skill of plugin.skills) {
    if (
      !canEmit(
        ctx,
        plugin,
        harness,
        "skill",
        skill.name,
        fallbackMessage,
        skill.onUnsupported
      )
    ) {
      continue;
    }
    const dir = `${root.replace(/\/$/u, "")}/${skill.name}`;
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

const commandFrontmatter = (
  command: CommandDefinition
): Record<string, unknown> => ({
  ...(command.argumentHint ? { "argument-hint": command.argumentHint } : {}),
  ...(command.allowedTools
    ? { "allowed-tools": command.allowedTools.join(", ") }
    : {}),
  description: command.description ?? command.name,
  name: command.name,
  ...command.frontmatter,
});

export const emitCommandFiles = function emitCommandFiles(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  pathFor: (command: CommandDefinition) => string,
  fallbackMessage: string
): void {
  for (const command of plugin.commands) {
    if (
      !canEmit(
        ctx,
        plugin,
        harness,
        "command",
        command.name,
        fallbackMessage,
        command.onUnsupported
      )
    ) {
      continue;
    }
    const filePath = pathFor(command);
    ctx.files.push({
      contents: withFrontmatter(
        commandFrontmatter(command),
        command.instructions
      ),
      path: filePath,
    });
    const assetRoot = filePath.replace(/\.md$/u, ".assets");
    emitAssets(ctx.files, command.assets, assetRoot);
  }
};

const agentBody = (
  ctx: AdapterContext,
  harness: HarnessId,
  agent: SubagentDefinition
): string => {
  if (!agent.filePatterns?.length) {
    return agent.instructions;
  }
  ctx.warnings.push(
    warnDegrade(
      harness,
      "agent",
      agent.name,
      "File-pattern gating was folded into the generated agent prompt."
    )
  );
  return [
    `Engage this agent only for files matching: ${agent.filePatterns.join(", ")}.`,
    "",
    agent.instructions,
  ].join("\n");
};

export const emitAgentFiles = function emitAgentFiles(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId,
  pathFor: (agent: SubagentDefinition) => string,
  fallbackMessage: string
): void {
  for (const agent of plugin.agents) {
    if (
      !canEmit(
        ctx,
        plugin,
        harness,
        "agent",
        agent.name,
        fallbackMessage,
        agent.onUnsupported
      )
    ) {
      continue;
    }
    const override = agent.harness?.[harness];
    const filePath = pathFor(agent);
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
        agentBody(ctx, harness, agent)
      ),
      path: filePath,
    });
    emitAssets(ctx.files, agent.assets, filePath.replace(/\.md$/u, ".assets"));
  }
};

export const collectNativeHooks = function collectNativeHooks(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: HarnessId
): NativeHook[] {
  const hooks: NativeHook[] = [];
  for (const raw of plugin.hooks) {
    const hook = applyHookOverride(raw, harness);
    const cap = hookCapability(harness, hook.event);
    const { tier } = resolveHookTier(
      harness,
      hook.event,
      hook.handler.type,
      hook.onUnsupported ??
        plugin.config.harnessDefaults?.[harness]?.onUnsupported
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          harness,
          "hook",
          hook.id,
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by ${harness}.`
        )
      );
      continue;
    }
    if (tier === "drop") {
      ctx.warnings.push(
        warnDrop(
          harness,
          "hook",
          hook.id,
          `Event "${hook.event}" has no safe ${harness} representation; dropped.`
        )
      );
      continue;
    }
    if (hook.scopeAgent) {
      ctx.warnings.push(
        warnDegrade(
          harness,
          "hook",
          hook.id,
          `${harness} cannot portably scope this hook to "${hook.scopeAgent}"; intent was folded into instructions.`
        )
      );
      ctx.foldedGuidance.push(
        `For agent "${hook.scopeAgent}", on ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    if (!canRunNativeHookHandler(hook.handler, cap.handlerTypes)) {
      ctx.warnings.push(
        warnDegrade(
          harness,
          "hook",
          hook.id,
          `${harness} cannot execute "${hook.handler.type}" hook handlers; intent was folded into instructions.`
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
          harness,
          "hook",
          hook.id,
          cap.note ?? `Event "${hook.event}" is best-effort on ${harness}.`
        )
      );
    }
    if (hook.handler.type === "command" && hook.handler.async) {
      ctx.warnings.push(
        warnDegrade(
          harness,
          "hook",
          hook.id,
          `${harness} has no portable async hook flag; the hook was emitted synchronously.`
        )
      );
    }
    hooks.push({
      ...(hook.handler.type === "command"
        ? { command: resolveHookCommand(hook.handler.command, "unix") }
        : { prompt: hook.handler.prompt }),
      ...(hook.description ? { description: hook.description } : {}),
      event: cap.nativeName ?? hook.event,
      id: hook.id,
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
      ...(hook.handler.type === "command" && hook.handler.timeoutMs
        ? { timeoutMs: hook.handler.timeoutMs }
        : {}),
      type: hook.handler.type,
    });
  }
  return hooks;
};

export const groupedHookConfig = function groupedHookConfig(
  hooks: NativeHook[],
  options: { timeoutUnit?: "milliseconds" | "seconds"; wrapper?: boolean } = {}
): Record<string, unknown> {
  const byEvent: Record<string, unknown[]> = {};
  for (const hook of hooks) {
    const groups = byEvent[hook.event] ?? [];
    let timeout: number | undefined;
    if (hook.timeoutMs !== undefined) {
      timeout =
        options.timeoutUnit === "milliseconds"
          ? hook.timeoutMs
          : Math.ceil(hook.timeoutMs / 1000);
    }
    groups.push({
      hooks: [
        {
          ...(hook.command ? { command: hook.command } : {}),
          ...(hook.prompt ? { prompt: hook.prompt } : {}),
          ...(timeout === undefined ? {} : { timeout }),
          type: hook.type,
        },
      ],
      ...(hook.matcher ? { matcher: hook.matcher } : {}),
    });
    byEvent[hook.event] = groups;
  }
  return options.wrapper ? { hooks: byEvent } : byEvent;
};

export const flatHookConfig = function flatHookConfig(
  hooks: NativeHook[]
): Record<string, unknown> {
  const byEvent: Record<string, unknown[]> = {};
  for (const hook of hooks) {
    const entries = byEvent[hook.event] ?? [];
    entries.push({
      ...(hook.command ? { command: hook.command } : {}),
      ...(hook.description ? { description: hook.description } : {}),
      ...(hook.matcher ? { matcher: { tool_name: hook.matcher } } : {}),
      ...(hook.timeoutMs === undefined ? {} : { timeout: hook.timeoutMs }),
      type: hook.type,
    });
    byEvent[hook.event] = entries;
  }
  return byEvent;
};

export const emitMcpJson = function emitMcpJson(
  ctx: AdapterContext,
  plugin: PortablePlugin,
  harness: McpTarget,
  path: string,
  options: { rootVar?: string; wrapper?: string } = {}
): void {
  const servers = buildMcpServerMap(
    plugin,
    harness,
    options.rootVar ? { rootVar: options.rootVar } : {}
  );
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json(
        options.wrapper ? { [options.wrapper]: servers } : servers
      ),
      path,
    });
  }
  ctx.files.push(...toolGlueFiles(plugin));
};

export const appendFoldedGuidance = function appendFoldedGuidance(
  ctx: AdapterContext,
  existing: string
): string {
  if (ctx.foldedGuidance.length === 0) {
    return existing;
  }
  return [
    existing,
    "## Soubi fallbacks (auto-generated)",
    "",
    ...ctx.foldedGuidance.map((item) => `- ${item}`),
  ].join("\n\n");
};

export const hookHandlerText = function hookHandlerText(
  hook: HookDefinition
): string {
  return describeHookHandler(hook);
};
