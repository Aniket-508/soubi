import {
  applyHookOverride,
  convertMcpServer,
  describeHookHandler,
  emitAssets,
  emitPluginAssets,
  failHard,
  hookCapability,
  json,
  managedInstructions,
  recordUnsupported,
  resolveHookCommand,
  resolveHookTier,
  TOOL_SERVER_FILE,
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

const HARNESS = "amp" as const;
const AMP_MODES = new Set(["low", "medium", "high", "ultra"]);

interface Ctx {
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
  foldedGuidance: string[];
  agents: SubagentDefinition[];
  hooks: { hook: HookDefinition; nativeEvent: string }[];
}

const safeToolName = (name: string): string =>
  `delegate_${name.replaceAll(/[^a-zA-Z0-9_]/gu, "_")}`;

const renderFunctionBody = (source: string, indent = "      "): string =>
  source
    .split("\n")
    .map((line) => `${indent}${line}`)
    .join("\n");

const renderHookHandler = (
  hook: HookDefinition,
  nativeEvent: string
): string[] => {
  const guard = hook.matcher
    ? `if (!new RegExp(${JSON.stringify(hook.matcher)}, "u").test(String(event.tool ?? event.message ?? JSON.stringify(event)))) return;`
    : undefined;
  const eventGuard =
    hook.event === "PostToolUseFailure"
      ? 'if (event.status !== "error") return;'
      : undefined;
  const lines = [
    `  amp.on(${JSON.stringify(nativeEvent)}, async (event, ctx) => {`,
    ...(guard ? [`    ${guard}`] : []),
    ...(eventGuard ? [`    ${eventGuard}`] : []),
  ];

  if (hook.handler.type === "command") {
    lines.push(
      "    try {",
      `      await runHookCommand(${JSON.stringify(
        resolveHookCommand(hook.handler.command, "unix")
      )}, event, ctx);`,
      "    } catch (error) {",
      ...(nativeEvent === "tool.call"
        ? [
            '      return { action: "reject-and-continue", message: String(error?.message ?? error) };',
          ]
        : ["      throw error;"]),
      "    }"
    );
  } else if (hook.handler.type === "function") {
    lines.push(renderFunctionBody(hook.handler.jsSource, "    "));
  } else if (hook.handler.type === "prompt" && nativeEvent === "agent.start") {
    lines.push(
      `    return { message: { content: ${JSON.stringify(
        hook.handler.prompt
      )}, display: false } };`
    );
  }

  lines.push("  });");
  return lines;
};

const agentMode = (
  ctx: Ctx,
  agent: SubagentDefinition
): "low" | "medium" | "high" | "ultra" => {
  const requested = agent.harness?.amp?.model;
  if (requested && AMP_MODES.has(requested)) {
    return requested as "low" | "medium" | "high" | "ultra";
  }
  if (requested || (agent.model && agent.model !== "inherit")) {
    ctx.warnings.push(
      warnDegrade(
        HARNESS,
        "agent",
        agent.name,
        `Amp subagent handles use low/medium/high/ultra modes; model "${
          requested ?? agent.model
        }" was mapped to "medium".`
      )
    );
  }
  return "medium";
};

const renderAgent = (ctx: Ctx, agent: SubagentDefinition): string[] => {
  const mode = agentMode(ctx, agent);
  const guidance = [
    agent.filePatterns?.length
      ? `Only engage for files matching: ${agent.filePatterns.join(", ")}.`
      : "",
    agent.instructions,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (agent.allowedTools?.length) {
    ctx.warnings.push(
      warnDegrade(
        HARNESS,
        "agent",
        agent.name,
        "Amp built-in subagent handles do not accept a per-agent portable tool allowlist; the field was folded into the delegation prompt."
      )
    );
  }
  if (agent.filePatterns?.length) {
    ctx.warnings.push(
      warnDegrade(
        HARNESS,
        "agent",
        agent.name,
        "File-pattern gating was folded into the delegation prompt."
      )
    );
  }
  if (agent.hooks?.length) {
    ctx.warnings.push(
      warnDegrade(
        HARNESS,
        "hook",
        agent.name,
        "Amp subagent handles have no component-hook declaration; agent hooks were folded into the delegation prompt."
      )
    );
  }

  const componentHooks = (agent.hooks ?? [])
    .map((hook) => `On ${hook.event}, ${describeHookHandler(hook)}.`)
    .join("\n");
  const prompt = componentHooks
    ? `${guidance}\n\nLifecycle guidance:\n${componentHooks}`
    : guidance;
  const handle = `${safeToolName(agent.name)}Agent`;

  return [
    `  const ${handle} = amp.getBuiltinAgent(${JSON.stringify(mode)});`,
    "  amp.registerTool({",
    `    name: ${JSON.stringify(safeToolName(agent.name))},`,
    `    description: ${JSON.stringify(
      agent.description ?? `Delegate work to ${agent.name}`
    )},`,
    "    inputSchema: {",
    '      type: "object",',
    "      properties: {",
    `        request: { type: "string", description: "The task for ${agent.name}." },`,
    "      },",
    '      required: ["request"],',
    "    },",
    "    async execute(input, runCtx) {",
    '      const request = typeof input.request === "string" ? input.request : "";',
    '      if (!request.trim()) return "Missing delegation request.";',
    `      const result = await ${handle}.run(${JSON.stringify(
      `${prompt}\n\nRequested task:\n`
    )} + request, {`,
    "        parentThreadID: runCtx.thread.id,",
    "        timeoutMs: 10 * 60 * 1000,",
    "      });",
    "      return result.text;",
    "    },",
    "  });",
  ];
};

const renderPlugin = (ctx: Ctx, plugin: PortablePlugin): string => {
  const hasTools = plugin.tools.length > 0 && Boolean(plugin.toolBundle);
  const lines: string[] = [
    "// AUTO-GENERATED by Soubi. Do not edit by hand.",
    'import { spawn } from "node:child_process";',
    'import type { PluginAPI } from "@ampcode/plugin";',
    ...(hasTools
      ? [
          `import toolsModule from "../soubi/${plugin.config.id}/mcp/tools.mjs";`,
        ]
      : []),
    "",
    "const runHookCommand = (command, event, ctx) =>",
    "  new Promise((resolve, reject) => {",
    "    const child = spawn(command, {",
    "      env: { ...process.env, SOUBI_HOOK_EVENT: JSON.stringify(event) },",
    "      shell: true,",
    '      stdio: ["pipe", "pipe", "pipe"],',
    "    });",
    '    let stdout = "";',
    '    let stderr = "";',
    '    child.stdout.on("data", (chunk) => { stdout += String(chunk); });',
    '    child.stderr.on("data", (chunk) => { stderr += String(chunk); });',
    '    child.stdin.end(JSON.stringify(event) + "\\n");',
    '    child.on("error", reject);',
    '    child.on("close", (code) => {',
    "      if (code !== 0) {",
    '        reject(new Error(stderr.trim() || "Hook exited with " + code));',
    "        return;",
    "      }",
    "      const text = stdout.trim();",
    "      if (!text) { resolve(undefined); return; }",
    "      try { resolve(JSON.parse(text)); } catch { resolve(undefined); }",
    "    });",
    '    ctx?.signal?.addEventListener?.("abort", () => child.kill(), { once: true });',
    "  });",
    "",
    "export default function soubiAmpPlugin(amp: PluginAPI) {",
  ];

  if (hasTools) {
    lines.push(
      "  const toolList = Array.isArray(toolsModule) ? toolsModule : (toolsModule?.tools ?? []);",
      "  for (const tool of toolList) {",
      '    if (!tool?.name || typeof tool.execute !== "function") continue;',
      "    amp.registerTool({",
      "      name: tool.name,",
      '      description: tool.description ?? "",',
      '      inputSchema: tool.inputSchema ?? { type: "object", properties: {} },',
      "      async execute(input, toolCtx) {",
      '        return tool.execute(input, { harness: "amp", amp, ...toolCtx });',
      "      },",
      "    });",
      "  }"
    );
  }

  for (const command of plugin.commands) {
    lines.push(
      "  amp.registerCommand(",
      `    ${JSON.stringify(command.name)},`,
      "    {",
      `      title: ${JSON.stringify(command.name)},`,
      `      category: ${JSON.stringify(plugin.config.id)},`,
      `      description: ${JSON.stringify(
        command.description ?? command.name
      )},`,
      "    },",
      "    async (ctx) => {",
      "      if (!ctx.thread) {",
      `        await ctx.ui.notify(${JSON.stringify(
        `Start an Amp thread before running ${command.name}.`
      )});`,
      "        return;",
      "      }",
      `      await ctx.thread.append([{ type: "user-message", content: ${JSON.stringify(
        command.instructions
      )} }]);`,
      "    },",
      "  );"
    );
  }

  for (const agent of ctx.agents) {
    lines.push(...renderAgent(ctx, agent));
  }
  for (const { hook, nativeEvent } of ctx.hooks) {
    lines.push(...renderHookHandler(hook, nativeEvent));
  }

  lines.push("}", "");
  return lines.join("\n");
};

const emitSkills = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const skill of plugin.skills) {
    if (skill.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "skill",
          skill.name,
          "Amp Agent Skills do not recognize allowed-tools; the field was omitted."
        )
      );
    }
    const dir = `.agents/skills/${skill.name}`;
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

const collectHooks = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const raw of plugin.hooks) {
    const hook = applyHookOverride(raw, HARNESS);
    const cap = hookCapability(HARNESS, hook.event);
    const { tier } = resolveHookTier(
      HARNESS,
      hook.event,
      hook.handler.type,
      hook.onUnsupported ?? plugin.config.harnessDefaults?.amp?.onUnsupported
    );

    if (tier === "unsupported-hard") {
      ctx.failures.push(
        failHard(
          HARNESS,
          "hook",
          hook.id,
          `Hook "${hook.id}" (${hook.event}) is load-bearing but unsupported by Amp.`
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
          `Event "${hook.event}" has no Amp Plugin API event; dropped.`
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
          `Amp lifecycle events cannot scope to portable agent "${hook.scopeAgent}"; intent was folded into AGENTS.md.`
        )
      );
      ctx.foldedGuidance.push(
        `For agent "${hook.scopeAgent}", on ${hook.event}, ${describeHookHandler(hook)}.`
      );
      continue;
    }
    const supportsPrompt =
      hook.handler.type === "prompt" && cap.nativeName === "agent.start";
    if (
      hook.handler.type !== "command" &&
      hook.handler.type !== "function" &&
      !supportsPrompt
    ) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          `Amp cannot execute "${hook.handler.type}" for "${hook.event}"; intent was folded into AGENTS.md.`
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
          cap.note ?? `Event "${hook.event}" is observe-only on Amp.`
        )
      );
    }
    if (hook.handler.type === "command" && hook.handler.async) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "hook",
          hook.id,
          "Amp Plugin API handlers are already asynchronous; the portable async flag was omitted."
        )
      );
    }
    ctx.hooks.push({ hook, nativeEvent: cap.nativeName ?? hook.event });
  }
};

const collectAgents = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const agent of plugin.agents) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "agent",
      agent.name,
      "Amp exposes this role as a built-in-agent delegation tool rather than a declarative custom agent.",
      agent.onUnsupported
    );
    if (tier === "support" || tier === "degrade") {
      ctx.agents.push(agent);
    }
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
      path: "AGENTS.md",
    });
  }
};

const emitMcp = (ctx: Ctx, plugin: PortablePlugin): void => {
  const servers: Record<string, unknown> = {};
  for (const server of plugin.mcpServers) {
    servers[server.name] = convertMcpServer(server.config, HARNESS);
  }
  if (Object.keys(servers).length > 0) {
    ctx.files.push({
      contents: json({ "amp.mcpServers": servers }),
      path: ".amp/settings.json",
    });
  }
};

const emitPlugin = (ctx: Ctx, plugin: PortablePlugin): void => {
  for (const command of plugin.commands) {
    if (
      command.argumentHint ||
      /\$ARGUMENTS|\$[1-9]\d*/u.test(command.instructions)
    ) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "command",
          command.name,
          "Amp command-palette commands do not accept portable slash-command arguments; argument metadata was omitted."
        )
      );
    }
    if (command.allowedTools?.length) {
      ctx.warnings.push(
        warnDegrade(
          HARNESS,
          "command",
          command.name,
          "Amp commands cannot apply a per-command tool allowlist; the field was omitted."
        )
      );
    }
  }

  ctx.files.push({
    contents: renderPlugin(ctx, plugin),
    path: `.amp/plugins/${plugin.config.id}.ts`,
  });

  if (plugin.tools.length > 0 && plugin.toolBundle) {
    const bundleRoot = `.amp/soubi/${plugin.config.id}`;
    for (const file of toolGlueFiles(plugin)) {
      if (file.path === TOOL_SERVER_FILE) {
        continue;
      }
      ctx.files.push({ ...file, path: `${bundleRoot}/${file.path}` });
    }
  }
};

export const ampAdapter: HarnessAdapter = {
  displayName: "Amp",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx: Ctx = {
      agents: [],
      failures: [],
      files: [],
      foldedGuidance: [],
      hooks: [],
      warnings: [],
    };

    emitSkills(ctx, plugin);
    collectAgents(ctx, plugin);
    collectHooks(ctx, plugin);
    emitMcp(ctx, plugin);
    emitPlugin(ctx, plugin);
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

export default ampAdapter;
