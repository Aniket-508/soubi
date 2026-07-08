/**
 * Claude Code adapter.
 *
 * Claude Code is the richest target, so this adapter exercises the full
 * skill/agent/command/hook/asset surface and demonstrates every fallback tier:
 *   - native command hooks  → hooks/hooks.json                        (support)
 *   - prompt/agent hooks     → folded into AGENTS.md guidance          (degrade)
 *   - file-pattern gating    → folded into agent instructions          (degrade)
 *   - custom tools           → dropped, with a note about MCP          (drop)
 *
 * Output layout (a standard Claude Code plugin):
 *   .claude-plugin/plugin.json
 *   AGENTS.md
 *   skills/<name>/SKILL.md (+ co-located assets)
 *   commands/<name>.md
 *   agents/<name>.md
 *   hooks/hooks.json
 */

import {
  buildMcpServers,
  CLAUDE_COMPONENT_HOOK_EVENTS,
  failHard,
  hookCapability,
  resolveHookCommand,
  resolveHookTier,
  toolGlueFiles,
  warnDegrade,
  warnDrop,
  withFrontmatter,
  type BuildFailure,
  type BuildWarning,
  type EmitResult,
  type HarnessAdapter,
  type HookDefinition,
  type OutputFile,
  type PortablePlugin,
  type SubagentDefinition,
} from "@soubi/core";

const HARNESS = "claude" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  /** Degrade fallbacks folded into the top-level instructions doc. */
  foldedGuidance: string[];
}

export const claudeAdapter: HarnessAdapter = {
  id: HARNESS,
  displayName: "Claude Code",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = { files: [], warnings: [], failures: [], foldedGuidance: [] };

    emitManifest(ctx, plugin);
    emitSkills(ctx, plugin);
    emitCommands(ctx, plugin);
    emitAgents(ctx, plugin);
    emitHooks(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitPluginAssets(ctx, plugin);
    // Instructions last: it may absorb folded degrade guidance from above.
    emitInstructions(ctx, plugin);

    return { files: ctx.files, warnings: ctx.warnings, failures: ctx.failures };
  },
};

export default claudeAdapter;

/* -------------------------------------------------------------------------- */

function emitManifest(ctx: Ctx, plugin: PortablePlugin): void {
  const { config } = plugin;
  const manifest: Record<string, unknown> = {
    name: config.id,
    description: config.description,
    version: config.version ?? "0.0.0",
    ...(config.author ? { author: config.author } : {}),
    ...(config.marketplace ?? {}),
  };
  ctx.files.push({
    path: ".claude-plugin/plugin.json",
    contents: JSON.stringify(manifest, null, 2) + "\n",
  });
}

function emitInstructions(ctx: Ctx, plugin: PortablePlugin): void {
  const parts: string[] = [];
  if (plugin.instructions) parts.push(plugin.instructions.text);
  if (ctx.foldedGuidance.length > 0) {
    parts.push(
      [
        "## Soubi fallbacks (auto-generated)",
        "",
        "The following behaviors could not be expressed natively on Claude Code",
        "and were folded into these instructions as manual guidance:",
        "",
        ...ctx.foldedGuidance.map((g) => `- ${g}`),
      ].join("\n"),
    );
  }
  if (parts.length === 0) return;
  const fm = plugin.instructions?.frontmatter ?? {};
  ctx.files.push({
    path: "AGENTS.md",
    contents: withFrontmatter(fm, parts.join("\n\n")),
  });
}

function emitSkills(ctx: Ctx, plugin: PortablePlugin): void {
  for (const skill of plugin.skills) {
    const frontmatter: Record<string, unknown> = {
      name: skill.name,
      ...(skill.description ? { description: skill.description } : {}),
      ...(skill.allowedTools ? { "allowed-tools": skill.allowedTools } : {}),
      // Open frontmatter passthrough (ap-sdk gap #3).
      ...skill.frontmatter,
    };
    const dir = `skills/${skill.name}`;
    ctx.files.push({
      path: `${dir}/SKILL.md`,
      contents: withFrontmatter(frontmatter, skill.instructions),
    });
    for (const asset of skill.assets) {
      ctx.files.push({
        path: `${dir}/${asset.relativePath}`,
        contents: asset.contents,
      });
    }
  }
}

function emitCommands(ctx: Ctx, plugin: PortablePlugin): void {
  for (const cmd of plugin.commands) {
    const override = cmd.harness?.claude;
    const frontmatter: Record<string, unknown> = {
      ...(cmd.description ? { description: cmd.description } : {}),
      ...(cmd.argumentHint ? { "argument-hint": cmd.argumentHint } : {}),
      ...(cmd.allowedTools ? { "allowed-tools": cmd.allowedTools } : {}),
      ...(override?.model ? { model: override.model } : {}),
      ...cmd.frontmatter,
    };
    ctx.files.push({
      path: `commands/${cmd.name}.md`,
      contents: withFrontmatter(frontmatter, cmd.instructions),
    });
    for (const asset of cmd.assets) {
      ctx.files.push({
        path: `commands/${cmd.name}.assets/${asset.relativePath}`,
        contents: asset.contents,
      });
    }
  }
}

function emitAgents(ctx: Ctx, plugin: PortablePlugin): void {
  for (const agent of plugin.agents) {
    let body = agent.instructions;

    // File-pattern gating has no native Claude representation → degrade by
    // folding it into the agent's own instructions.
    if (agent.filePatterns && agent.filePatterns.length > 0) {
      body =
        `> Engage this specialist only for files matching: ` +
        `${agent.filePatterns.join(", ")}\n\n${body}`;
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "agent",
          agent.name,
          `file-pattern gating [${agent.filePatterns.join(", ")}] folded into instructions (no native subagent file-gating).`,
        ),
      );
    }

    const override = agent.harness?.claude;
    const frontmatter: Record<string, unknown> = {
      name: agent.name,
      ...(agent.description ? { description: agent.description } : {}),
      ...(override?.model ?? agent.model
        ? { model: override?.model ?? agent.model }
        : {}),
      ...(agent.allowedTools ? { tools: agent.allowedTools } : {}),
      ...agent.frontmatter,
    };

    const componentHooks = collectAgentFrontmatterHooks(ctx, agent);
    if (componentHooks) frontmatter.hooks = componentHooks;

    ctx.files.push({
      path: `agents/${agent.name}.md`,
      contents: withFrontmatter(frontmatter, body),
    });
  }
}

/**
 * Build the `hooks` object embedded in a Claude subagent's frontmatter. Only
 * PreToolUse/PostToolUse/Stop are valid component-level events; a Stop hook
 * auto-converts to a scoped SubagentStop (we annotate that intent). Hooks for
 * other events declared on an agent degrade into top-level guidance.
 */
function collectAgentFrontmatterHooks(
  ctx: Ctx,
  agent: SubagentDefinition,
): Record<string, unknown> | undefined {
  const hooks = agent.hooks ?? [];
  if (hooks.length === 0) return undefined;
  const grouped: Record<string, unknown[]> = {};

  for (const hook of hooks) {
    if (!CLAUDE_COMPONENT_HOOK_EVENTS.includes(hook.event)) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          `${agent.name}:${hook.id}`,
          `component-level hooks only support ${CLAUDE_COMPONENT_HOOK_EVENTS.join("/")}; "${hook.event}" folded into guidance.`,
        ),
      );
      ctx.foldedGuidance.push(
        `Subagent "${agent.name}": on ${hook.event}, ${describeHandler(hook)}.`,
      );
      continue;
    }
    if (hook.handler.type !== "command") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          `${agent.name}:${hook.id}`,
          `only command handlers are native; "${hook.handler.type}" handler folded into guidance.`,
        ),
      );
      ctx.foldedGuidance.push(
        `Subagent "${agent.name}": on ${hook.event}, ${describeHandler(hook)}.`,
      );
      continue;
    }
    // Stop inside a subagent's frontmatter is scoped → SubagentStop.
    const eventName = hook.event === "Stop" ? "SubagentStop" : hook.event;
    (grouped[eventName] ??= []).push(commandHookEntry(hook));
  }

  return Object.keys(grouped).length > 0 ? grouped : undefined;
}

function emitHooks(ctx: Ctx, plugin: PortablePlugin): void {
  // Only top-level (non-agent-scoped) hooks go into hooks.json; scoped ones are
  // emitted inside agent frontmatter by emitAgents.
  const topLevel = plugin.hooks.filter((h) => !h.scopeAgent);
  const byEvent: Record<string, unknown[]> = {};

  for (const raw of topLevel) {
    const hook = applyHookOverride(raw);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported,
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `hook "${hook.id}" (${hook.event}) marked load-bearing but unsupported on Claude Code.`,
        ),
      );
      continue;
    }
    if (tier === "drop") {
      ctx.warnings.push(
        warnDrop(
          HARNESS,
          "hook",
          hook.id,
          `event "${hook.event}" has no Claude Code representation; dropped.`,
        ),
      );
      continue;
    }
    if (tier === "degrade") {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `"${hook.event}" / "${hook.handler.type}" handler folded into instructions (not natively executable).`,
        ),
      );
      ctx.foldedGuidance.push(
        `On ${hook.event}${hook.matcher ? ` (matching ${hook.matcher})` : ""}, ${describeHandler(hook)}.`,
      );
      continue;
    }

    const eventName = cap.nativeName ?? hook.event;
    (byEvent[eventName] ??= []).push(matcherGroup(hook));
  }

  if (Object.keys(byEvent).length > 0) {
    ctx.files.push({
      path: "hooks/hooks.json",
      contents: JSON.stringify({ hooks: byEvent }, null, 2) + "\n",
    });
  }
}

/**
 * Emit MCP config (`.mcp.json`) plus, when the plugin defines tools, the
 * generated MCP stdio server that exposes them. Author-declared MCP servers and
 * the generated tool server are merged into one `mcpServers` object.
 */
function emitMcpAndTools(ctx: Ctx, plugin: PortablePlugin): void {
  const servers = buildMcpServers(plugin, { rootVar: "${CLAUDE_PLUGIN_ROOT}" });
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      path: ".mcp.json",
      contents: JSON.stringify({ mcpServers: servers }, null, 2) + "\n",
    });
  }
  for (const file of toolGlueFiles(plugin)) {
    ctx.files.push(file);
  }
}

function emitPluginAssets(ctx: Ctx, plugin: PortablePlugin): void {
  for (const asset of plugin.assets) {
    ctx.files.push({
      path: asset.relativePath,
      contents: asset.contents,
      ...(asset.executable ? { executable: true } : {}),
    });
  }
}

/* -------------------------------------------------------------------------- */
/*  small builders                                                            */
/* -------------------------------------------------------------------------- */

/** Apply per-harness event/matcher overrides for Claude before mapping. */
function applyHookOverride(hook: HookDefinition): HookDefinition {
  const override = hook.harness?.claude;
  if (!override) return hook;
  return {
    ...hook,
    event: override.event ?? hook.event,
    matcher:
      override.matcher === null
        ? undefined
        : (override.matcher ?? hook.matcher),
  };
}

function matcherGroup(hook: HookDefinition): Record<string, unknown> {
  return {
    ...(hook.matcher ? { matcher: hook.matcher } : {}),
    hooks: [commandHookEntry(hook)],
  };
}

function commandHookEntry(hook: HookDefinition): Record<string, unknown> {
  if (hook.handler.type !== "command") return { type: "command", command: "" };
  return {
    type: "command",
    command: resolveHookCommand(hook.handler.command, "unix"),
    ...(hook.handler.timeoutMs ? { timeout: Math.round(hook.handler.timeoutMs / 1000) } : {}),
    // Claude natively supports non-blocking hooks.
    ...(hook.handler.async ? { async: true } : {}),
  };
}

function describeHandler(hook: HookDefinition): string {
  switch (hook.handler.type) {
    case "command":
      return `run \`${resolveHookCommand(hook.handler.command, "unix")}\``;
    case "prompt":
      return `inject the guidance: "${truncate(hook.handler.prompt)}"`;
    case "agent":
      return `delegate to the "${hook.handler.agent}" subagent`;
    case "function":
      return `run the codegen'd function handler`;
  }
}

function truncate(s: string, n = 120): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? flat.slice(0, n - 1) + "…" : flat;
}
