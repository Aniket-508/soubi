/**
 * OpenCode adapter.
 *
 * OpenCode does not have a declarative `hooks.json`; hooks are TypeScript
 * functions returned from a plugin module (`tool.execute.before`,
 * `tool.execute.after`, `event`). So this adapter *codegens* a plugin module
 * from the portable hook definitions rather than translating field names — the
 * structurally-different emission model called out in the spec.
 *
 * Output layout (a local OpenCode plugin tree):
 *   AGENTS.md
 *   skill/<name>/SKILL.md (+ assets)
 *   agent/<name>.md
 *   command/<name>.md
 *   tool/<name>.ts            (codegen'd custom tools)
 *   plugin/<id>.ts            (codegen'd hook module)
 */

import {
  hookCapability,
  isHttpMcpServer,
  resolveHookCommand,
  resolveHookTier,
  toolGlueFiles,
  toolServerName,
  TOOL_SERVER_FILE,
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
  failHard,
} from "@soubi/core";

const HARNESS = "opencode" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
}

export const opencodeAdapter: HarnessAdapter = {
  id: HARNESS,
  displayName: "OpenCode",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = { files: [], warnings: [], failures: [], foldedGuidance: [] };

    emitSkills(ctx, plugin);
    emitAgents(ctx, plugin);
    emitCommands(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitPluginModule(ctx, plugin);
    emitPluginAssets(ctx, plugin);
    emitInstructions(ctx, plugin);

    return { files: ctx.files, warnings: ctx.warnings, failures: ctx.failures };
  },
};

export default opencodeAdapter;

/* -------------------------------------------------------------------------- */

function emitInstructions(ctx: Ctx, plugin: PortablePlugin): void {
  const parts: string[] = [];
  if (plugin.instructions) parts.push(plugin.instructions.text);
  if (ctx.foldedGuidance.length > 0) {
    parts.push(
      [
        "## Soubi fallbacks (auto-generated)",
        "",
        ...ctx.foldedGuidance.map((g) => `- ${g}`),
      ].join("\n"),
    );
  }
  if (parts.length === 0) return;
  ctx.files.push({
    path: "AGENTS.md",
    contents: withFrontmatter(plugin.instructions?.frontmatter ?? {}, parts.join("\n\n")),
  });
}

function emitSkills(ctx: Ctx, plugin: PortablePlugin): void {
  for (const skill of plugin.skills) {
    const frontmatter: Record<string, unknown> = {
      name: skill.name,
      ...(skill.description ? { description: skill.description } : {}),
      // OpenCode silently ignores unknown SKILL.md frontmatter, so passthrough
      // is safe (ap-sdk gap #3).
      ...skill.frontmatter,
    };
    const dir = `skill/${skill.name}`;
    ctx.files.push({
      path: `${dir}/SKILL.md`,
      contents: withFrontmatter(frontmatter, skill.instructions),
    });
    for (const asset of skill.assets) {
      ctx.files.push({ path: `${dir}/${asset.relativePath}`, contents: asset.contents });
    }
  }
}

function emitAgents(ctx: Ctx, plugin: PortablePlugin): void {
  for (const agent of plugin.agents) {
    let body = agent.instructions;
    if (agent.filePatterns && agent.filePatterns.length > 0) {
      body = `> Engage only for files matching: ${agent.filePatterns.join(", ")}\n\n${body}`;
    }
    const override = agent.harness?.opencode;
    const frontmatter: Record<string, unknown> = {
      description: agent.description ?? agent.name,
      ...(override?.model ?? agent.model
        ? { model: override?.model ?? agent.model }
        : {}),
      mode: override?.mode ?? "subagent",
      ...(override?.temperature !== undefined
        ? { temperature: override.temperature }
        : {}),
      ...agent.frontmatter,
    };
    ctx.files.push({
      path: `agent/${agent.name}.md`,
      contents: withFrontmatter(frontmatter, body),
    });
  }
}

function emitCommands(ctx: Ctx, plugin: PortablePlugin): void {
  for (const cmd of plugin.commands) {
    const frontmatter: Record<string, unknown> = {
      ...(cmd.description ? { description: cmd.description } : {}),
      ...(cmd.argumentHint ? { "argument-hint": cmd.argumentHint } : {}),
      ...cmd.frontmatter,
    };
    ctx.files.push({
      path: `command/${cmd.name}.md`,
      contents: withFrontmatter(frontmatter, cmd.instructions),
    });
  }
}

/**
 * Emit `opencode.json` with the `mcp` key (author MCP servers + the generated
 * tool server) plus the tool glue files. OpenCode consumes both remote and
 * local (stdio) MCP servers, so the plugin's tools reach the agent through the
 * same generated server used by the other harnesses.
 */
function emitMcpAndTools(ctx: Ctx, plugin: PortablePlugin): void {
  const mcp: Record<string, unknown> = {};

  for (const server of plugin.mcpServers) {
    mcp[server.name] = isHttpMcpServer(server.config)
      ? {
          type: "remote",
          url: server.config.url,
          ...(server.config.headers ? { headers: server.config.headers } : {}),
          enabled: true,
        }
      : {
          type: "local",
          command: [
            server.config.command,
            ...(server.config.args ?? []),
          ],
          ...(server.config.env ? { environment: server.config.env } : {}),
          enabled: true,
        };
  }

  const glue = toolGlueFiles(plugin);
  if (glue.length > 0) {
    mcp[toolServerName(plugin)] = {
      type: "local",
      command: ["npx", "-y", "tsx", TOOL_SERVER_FILE],
      enabled: true,
    };
    for (const file of glue) ctx.files.push(file);
  }

  if (Object.keys(mcp).length > 0) {
    ctx.files.push({
      path: "opencode.json",
      contents:
        JSON.stringify(
          { $schema: "https://opencode.ai/config.json", mcp },
          null,
          2,
        ) + "\n",
    });
  }
}

/* -------------------------------------------------------------------------- */
/*  Hook codegen — the structurally-different part                            */
/* -------------------------------------------------------------------------- */

function emitPluginModule(ctx: Ctx, plugin: PortablePlugin): void {
  const beforeTool: HookDefinition[] = [];
  const afterTool: HookDefinition[] = [];
  const eventHooks: Array<{ hook: HookDefinition; nativeEvent: string }> = [];

  for (const raw of plugin.hooks) {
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
        failHard(HARNESS, "hook", hook.id, `hook "${hook.id}" (${hook.event}) load-bearing but unsupported on OpenCode.`),
      );
      continue;
    }
    if (tier === "drop") {
      ctx.warnings.push(
        warnDrop(HARNESS, "hook", hook.id, `event "${hook.event}" has no OpenCode representation; dropped.`),
      );
      continue;
    }
    if (hook.handler.type === "prompt" || hook.handler.type === "agent") {
      ctx.warnings.push(
        warnDegrade(HARNESS, "hook", hook.id, `"${hook.handler.type}" handler folded into AGENTS.md (OpenCode hooks run code, not prompts).`),
      );
      ctx.foldedGuidance.push(`On ${hook.event}, ${describeHandler(hook)}.`);
      continue;
    }
    if (tier === "degrade") {
      ctx.warnings.push(
        warnDegrade(HARNESS, "hook", hook.id, `"${hook.event}" emitted as best-effort on OpenCode.`),
      );
    }

    const native = cap.nativeName ?? "";
    if (native === "tool.execute.before") beforeTool.push(hook);
    else if (native === "tool.execute.after") afterTool.push(hook);
    else eventHooks.push({ hook, nativeEvent: native.replace(/^event:/, "") });
  }

  const src = renderPluginModule(plugin, beforeTool, afterTool, eventHooks);
  ctx.files.push({ path: `plugin/${plugin.config.id}.ts`, contents: src });
}

function renderPluginModule(
  plugin: PortablePlugin,
  beforeTool: HookDefinition[],
  afterTool: HookDefinition[],
  eventHooks: Array<{ hook: HookDefinition; nativeEvent: string }>,
): string {
  const ident = toIdent(plugin.config.id);
  const lines: string[] = [];
  lines.push(`// AUTO-GENERATED by Soubi. Do not edit by hand.`);
  lines.push(`// Portable hook definitions codegen'd into an OpenCode plugin module.`);
  lines.push(`import type { Plugin } from "@opencode-ai/plugin";`);
  lines.push("");
  lines.push(`export const ${ident}: Plugin = async ({ project, client, $, directory, worktree }) => {`);
  lines.push(`  return {`);

  if (beforeTool.length > 0) {
    lines.push(`    "tool.execute.before": async (input, output) => {`);
    for (const h of beforeTool) lines.push(indent(renderToolHook(h), 6));
    lines.push(`    },`);
  }
  if (afterTool.length > 0) {
    lines.push(`    "tool.execute.after": async (input, output) => {`);
    for (const h of afterTool) lines.push(indent(renderToolHook(h), 6));
    lines.push(`    },`);
  }
  if (eventHooks.length > 0) {
    lines.push(`    event: async ({ event }) => {`);
    for (const { hook, nativeEvent } of eventHooks) {
      lines.push(`      if (event.type === ${JSON.stringify(nativeEvent)}) {`);
      lines.push(indent(renderEventHook(hook), 8));
      lines.push(`      }`);
    }
    lines.push(`    },`);
  }

  lines.push(`  };`);
  lines.push(`};`);
  lines.push("");
  return lines.join("\n");
}

function renderToolHook(hook: HookDefinition): string {
  // `matcher` is a Claude-style regex pattern (e.g. "Edit|Write"); pass it
  // through to RegExp rather than escaping it as a literal string.
  const guard = hook.matcher
    ? `if (!new RegExp(${JSON.stringify(hook.matcher)}).test(input.tool)) return;\n`
    : "";
  if (hook.handler.type === "function") {
    return guard + hook.handler.jsSource;
  }
  if (hook.handler.type === "command") {
    return (
      guard +
      `// ${hook.event} → run command\nawait $\`${escapeBacktick(resolveHookCommand(hook.handler.command, "unix"))}\`;`
    );
  }
  return guard + `// (no-op)`;
}

function renderEventHook(hook: HookDefinition): string {
  if (hook.handler.type === "function") return hook.handler.jsSource;
  if (hook.handler.type === "command") {
    return `await $\`${escapeBacktick(resolveHookCommand(hook.handler.command, "unix"))}\`;`;
  }
  return `// (no-op)`;
}

/** Apply per-harness event/matcher overrides for OpenCode before mapping. */
function applyHookOverride(hook: HookDefinition): HookDefinition {
  const override = hook.harness?.opencode;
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

/* -------------------------------------------------------------------------- */

function emitPluginAssets(ctx: Ctx, plugin: PortablePlugin): void {
  for (const asset of plugin.assets) {
    ctx.files.push({
      path: asset.relativePath,
      contents: asset.contents,
      ...(asset.executable ? { executable: true } : {}),
    });
  }
}

function describeHandler(hook: HookDefinition): string {
  switch (hook.handler.type) {
    case "command":
      return `run \`${resolveHookCommand(hook.handler.command, "unix")}\``;
    case "prompt":
      return `apply the guidance: "${hook.handler.prompt.replace(/\s+/g, " ").trim().slice(0, 120)}"`;
    case "agent":
      return `delegate to the "${hook.handler.agent}" subagent`;
    case "function":
      return `run the function handler`;
  }
}

function toIdent(id: string): string {
  const camel = id.replace(/[^a-zA-Z0-9]+(.)?/g, (_m, c: string | undefined) =>
    c ? c.toUpperCase() : "",
  );
  const safe = camel.replace(/^[^a-zA-Z_]+/, "") || "soubiPlugin";
  return safe.charAt(0).toUpperCase() + safe.slice(1) + "Plugin";
}

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((l) => (l.length > 0 ? pad + l : l))
    .join("\n");
}

function escapeBacktick(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}
