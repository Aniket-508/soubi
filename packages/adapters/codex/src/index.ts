/**
 * Codex CLI adapter.
 *
 * Codex has a deliberately narrower surface than Claude even where event names
 * overlap: it executes **command-type** hook handlers but parses-then-skips
 * prompt- and agent-type handlers (no-op). It also has no skill or subagent
 * primitive. This adapter therefore demonstrates `degrade` heavily:
 *   - skills      → folded into AGENTS.md sections           (degrade)
 *   - subagents   → flattened into AGENTS.md sections        (degrade)
 *   - command hooks → emitted to hooks.toml                  (support)
 *   - prompt/agent hooks → folded into AGENTS.md as guidance (degrade)
 *
 * Output layout:
 *   AGENTS.md            (instructions + flattened skills/agents + folded hooks)
 *   prompts/<name>.md    (commands → Codex custom prompts)
 *   hooks.toml           (command hooks, ready to merge into config.toml)
 */

import {
  buildMcpServers,
  failHard,
  hookCapability,
  resolveHookCommand,
  resolveHookTier,
  toolGlueFiles,
  warnDegrade,
  warnDrop,
  type BuildFailure,
  type BuildWarning,
  type EmitResult,
  type HarnessAdapter,
  type HookDefinition,
  type OutputFile,
  type PortablePlugin,
} from "@soubi/core";

const HARNESS = "codex" as const;

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  instructionSections: string[];
  foldedGuidance: string[];
}

export const codexAdapter: HarnessAdapter = {
  id: HARNESS,
  displayName: "Codex CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      files: [],
      warnings: [],
      failures: [],
      instructionSections: [],
      foldedGuidance: [],
    };

    if (plugin.instructions) ctx.instructionSections.push(plugin.instructions.text);

    flattenSkills(ctx, plugin);
    flattenAgents(ctx, plugin);
    emitCommands(ctx, plugin);
    emitHooks(ctx, plugin);
    emitMcpAndTools(ctx, plugin);
    emitInstructions(ctx, plugin);
    emitPluginAssets(ctx, plugin);

    return { files: ctx.files, warnings: ctx.warnings, failures: ctx.failures };
  },
};

export default codexAdapter;

/* -------------------------------------------------------------------------- */

function flattenSkills(ctx: Ctx, plugin: PortablePlugin): void {
  for (const skill of plugin.skills) {
    ctx.warnings.push(
      warnDegrade(HARNESS, "skill", skill.name, `no skill primitive in Codex; folded into AGENTS.md.`),
    );
    const header = `## Skill: ${skill.name}`;
    const desc = skill.description ? `\n_${skill.description}_\n` : "";
    ctx.instructionSections.push(`${header}${desc}\n${skill.instructions}`);
    // Skill assets still ship through (asset tier = support).
    for (const asset of skill.assets) {
      ctx.files.push({
        path: `skills/${skill.name}/${asset.relativePath}`,
        contents: asset.contents,
      });
    }
  }
}

function flattenAgents(ctx: Ctx, plugin: PortablePlugin): void {
  for (const agent of plugin.agents) {
    ctx.warnings.push(
      warnDegrade(HARNESS, "agent", agent.name, `no subagent primitive in Codex; flattened into AGENTS.md.`),
    );
    const header = `## Subagent role: ${agent.name}`;
    const desc = agent.description ? `\n_${agent.description}_\n` : "";
    const gate =
      agent.filePatterns && agent.filePatterns.length > 0
        ? `\n> Apply this role only for files matching: ${agent.filePatterns.join(", ")}\n`
        : "";
    ctx.instructionSections.push(`${header}${desc}${gate}\n${agent.instructions}`);
  }
}

function emitCommands(ctx: Ctx, plugin: PortablePlugin): void {
  for (const cmd of plugin.commands) {
    const header = cmd.description ? `# ${cmd.description}\n\n` : "";
    ctx.files.push({
      path: `prompts/${cmd.name}.md`,
      contents: header + cmd.instructions + "\n",
    });
  }
}

function emitHooks(ctx: Ctx, plugin: PortablePlugin): void {
  const tomlBlocks: string[] = [];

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
        failHard(HARNESS, "hook", hook.id, `hook "${hook.id}" (${hook.event}) load-bearing but unsupported on Codex CLI.`),
      );
      continue;
    }
    if (tier === "drop") {
      ctx.warnings.push(
        warnDrop(HARNESS, "hook", hook.id, `event "${hook.event}" has no Codex CLI representation; dropped.`),
      );
      continue;
    }

    if (hook.handler.type !== "command") {
      // Codex parses prompt/agent handlers then skips them → fold into guidance.
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Codex skips "${hook.handler.type}" handlers (no-op); intent folded into AGENTS.md.`,
        ),
      );
      ctx.foldedGuidance.push(`On ${hook.event}, ${describeHandler(hook)}.`);
      continue;
    }

    const native = cap.nativeName ?? hook.event;
    tomlBlocks.push(renderTomlHook(native, hook));
  }

  if (ctx.foldedGuidance.length > 0) {
    ctx.instructionSections.push(
      ["## Soubi fallbacks (auto-generated)", "", ...ctx.foldedGuidance.map((g) => `- ${g}`)].join("\n"),
    );
  }

  if (tomlBlocks.length > 0) {
    ctx.files.push({
      path: "hooks.toml",
      contents:
        `# Generated by Soubi. Merge into ~/.codex/config.toml.\n` +
        tomlBlocks.join("\n") +
        "\n",
    });
  }
}

/**
 * Emit `.mcp.json` (author MCP servers + generated tool server). Codex reads
 * MCP servers from its config; the generated server exposes the plugin's tools.
 */
function emitMcpAndTools(ctx: Ctx, plugin: PortablePlugin): void {
  const servers = buildMcpServers(plugin);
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

function emitInstructions(ctx: Ctx, plugin: PortablePlugin): void {
  if (ctx.instructionSections.length === 0) return;
  const banner = `<!-- Generated by Soubi for ${plugin.config.id}. -->\n\n`;
  ctx.files.push({
    path: "AGENTS.md",
    contents: banner + ctx.instructionSections.join("\n\n---\n\n") + "\n",
  });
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

/** Apply per-harness event/matcher overrides for Codex before mapping. */
function applyHookOverride(hook: HookDefinition): HookDefinition {
  const override = hook.harness?.codex;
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

function renderTomlHook(nativeEvent: string, hook: HookDefinition): string {
  const command =
    hook.handler.type === "command"
      ? resolveHookCommand(hook.handler.command, "unix")
      : "";
  const matcher = hook.matcher ? `\nmatcher = ${JSON.stringify(hook.matcher)}` : "";
  return `[[hooks.${nativeEvent}]]\ntype = "command"\ncommand = ${JSON.stringify(command)}${matcher}`;
}

function describeHandler(hook: HookDefinition): string {
  switch (hook.handler.type) {
    case "command":
      return `run \`${resolveHookCommand(hook.handler.command, "unix")}\``;
    case "prompt":
      return `apply the guidance: "${hook.handler.prompt.replace(/\s+/g, " ").trim().slice(0, 120)}"`;
    case "agent":
      return `delegate to the "${hook.handler.agent}" role`;
    case "function":
      return `run the function handler`;
  }
}
