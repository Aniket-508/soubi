import {
  emitAssets,
  isHttpMcpServer,
  recordUnsupported,
  toolGlueFiles,
  warnDegrade,
} from "../../core/index.js";
import type {
  EmitResult,
  HarnessAdapter,
  McpServerDefinition,
  PortablePlugin,
  ToolDefinition,
} from "../../core/index.js";
import {
  appendFoldedGuidance,
  collectNativeHooks,
  createAdapterContext,
} from "../shared/markdown.js";
import type { NativeHook } from "../shared/markdown.js";

const HARNESS = "maki" as const;

const luaString = (value: string): string => JSON.stringify(value);

const safeIdentifier = (value: string): string => {
  const normalized = value.replaceAll(/[^a-zA-Z0-9_]/gu, "_");
  return /^[a-zA-Z_]/u.test(normalized) ? normalized : `soubi_${normalized}`;
};

const renderCommand = (
  name: string,
  description: string,
  prompt: string
): string => `maki.api.register_command({
  name = ${luaString(name)},
  description = ${luaString(description)},
  nargs = "*",
  handler = function(opts)
    local prompt = ${luaString(prompt)}
    prompt = prompt:gsub("%$ARGUMENTS", opts.args or "")
    local _, err = maki.session.prompt(prompt)
    if err then maki.log.error(err) end
  end,
})`;

const renderHook = (hook: NativeHook): string => {
  const timeout = hook.timeoutMs ?? 30_000;
  return `maki.api.create_autocmd(${luaString(hook.event)}, {
  callback = function(ev)
    local event_json, encode_err = maki.json.encode(ev)
    if encode_err then
      maki.log.error(encode_err)
      return
    end
    local job = maki.fn.jobstart(${luaString(hook.command ?? "")}, {
      env = { SOUBI_HOOK_EVENT = event_json },
    })
    local result = maki.fn.jobwait(job, ${timeout})
    if not result then
      maki.log.error(${luaString(`Soubi hook ${hook.id} timed out.`)})
    elseif result.exit_code ~= 0 then
      maki.log.error(result.stderr)
    end
  end,
})`;
};

const renderTool = (
  ctx: ReturnType<typeof createAdapterContext>,
  tool: ToolDefinition,
  runnerPath: string
): string => {
  const nativeName = safeIdentifier(tool.name);
  if (nativeName !== tool.name) {
    ctx.warnings.push(
      warnDegrade(
        HARNESS,
        "tool",
        tool.name,
        `Maki tool identifiers only allow letters, numbers, and underscores; emitted as "${nativeName}".`
      )
    );
  }
  return `do
  local schema, schema_err = maki.json.decode(${luaString(
    JSON.stringify(tool.inputSchema ?? { type: "object" })
  )})
  if schema_err then error(schema_err) end
  maki.api.register_tool({
    name = ${luaString(nativeName)},
    description = ${luaString(tool.description ?? tool.name)},
    schema = schema,
    handler = function(input)
      local input_json, encode_err = maki.json.encode(input)
      if encode_err then return { llm_output = encode_err, is_error = true } end
      local job = maki.fn.jobstart('npx -y tsx "$SOUBI_MAKI_RUNNER" "$SOUBI_TOOL_NAME"', {
        env = {
          SOUBI_MAKI_RUNNER = maki.env.config_dir() .. ${luaString(`/${runnerPath}`)},
          SOUBI_TOOL_INPUT = input_json,
          SOUBI_TOOL_NAME = ${luaString(tool.name)},
        },
      })
      local result = maki.fn.jobwait(job, 30000)
      if not result then
        return { llm_output = "Soubi tool timed out.", is_error = true }
      end
      if result.exit_code ~= 0 then
        return { llm_output = result.stderr, is_error = true }
      end
      return result.stdout
    end,
  })
end`;
};

const renderAgent = (
  name: string,
  description: string,
  instructions: string,
  allowedTools?: string[]
): string => `maki.api.register_tool({
  name = ${luaString(safeIdentifier(`delegate_${name}`))},
  description = ${luaString(description)},
  schema = {
    type = "object",
    properties = {
      task = { type = "string", description = "Task to delegate." },
    },
    required = { "task" },
  },
  handler = function(input, ctx)
    local tools, tools_err = maki.agent.tools(ctx, {
      audience = "general_sub",
      ${
        allowedTools?.length
          ? `only = { ${allowedTools
              .map((tool) => luaString(tool.toLowerCase()))
              .join(", ")} },`
          : ""
      }
    })
    if tools_err then return { llm_output = tools_err, is_error = true } end
    local session, session_err = maki.agent.session(ctx, {
      name = ${luaString(name)},
      system = ${luaString(instructions)},
      tools = tools,
    })
    if session_err then
      return { llm_output = session_err, is_error = true }
    end
    local response, prompt_err = session:prompt(input.task)
    session:close()
    if prompt_err then return { llm_output = prompt_err, is_error = true } end
    return response.text
  end,
})`;

const toolRunner = `#!/usr/bin/env npx tsx
import mod from "./mcp/tools.ts";

const tools = Array.isArray(mod) ? mod : (mod?.tools ?? []);
const tool = tools.find((candidate) => candidate?.name === process.env.SOUBI_TOOL_NAME);
if (!tool || typeof tool.execute !== "function") {
  console.error(\`Unknown Soubi tool: \${process.env.SOUBI_TOOL_NAME ?? ""}\`);
  process.exitCode = 1;
} else {
  try {
    const input = JSON.parse(process.env.SOUBI_TOOL_INPUT ?? "{}");
    const output = await tool.execute(input, {});
    process.stdout.write(typeof output === "string" ? output : JSON.stringify(output ?? null));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
`;

const tomlString = (value: string): string => JSON.stringify(value);

const inlineToml = (values: Record<string, string>): string =>
  `{ ${Object.entries(values)
    .map(([key, value]) => `${tomlString(key)} = ${tomlString(value)}`)
    .join(", ")} }`;

const renderMcpServer = (server: McpServerDefinition): string => {
  const lines = [`[mcp.${tomlString(server.name)}]`];
  if (isHttpMcpServer(server.config)) {
    lines.push(`url = ${tomlString(server.config.url)}`);
    if (server.config.headers) {
      lines.push(`headers = ${inlineToml(server.config.headers)}`);
    }
  } else {
    lines.push(
      `command = [${[server.config.command, ...(server.config.args ?? [])]
        .map(tomlString)
        .join(", ")}]`
    );
    if (server.config.cwd) {
      lines.push(
        `environment = ${inlineToml({
          SOUBI_MCP_CWD: server.config.cwd,
          ...server.config.env,
        })}`
      );
    } else if (server.config.env) {
      lines.push(`environment = ${inlineToml(server.config.env)}`);
    }
  }
  return lines.join("\n");
};

type MakiContext = ReturnType<typeof createAdapterContext>;

const emitSkills = (
  ctx: MakiContext,
  plugin: PortablePlugin,
  lua: string[],
  dataRoot: string
): void => {
  for (const skill of plugin.skills) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "skill",
      skill.name,
      "Maki registered the portable skill as a prompt-producing slash command.",
      skill.onUnsupported
    );
    if (tier === "support" || tier === "degrade") {
      lua.push(
        renderCommand(
          skill.name,
          skill.description ?? skill.name,
          skill.instructions
        )
      );
      emitAssets(ctx.files, skill.assets, `${dataRoot}/skills/${skill.name}`);
    }
  }
};

const emitCommands = (
  ctx: MakiContext,
  plugin: PortablePlugin,
  lua: string[],
  dataRoot: string
): void => {
  for (const command of plugin.commands) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "command",
      command.name,
      "Maki registered the portable command as a native slash command.",
      command.onUnsupported
    );
    if (tier === "support" || tier === "degrade") {
      lua.push(
        renderCommand(
          command.name,
          command.description ?? command.name,
          command.instructions
        )
      );
      emitAssets(
        ctx.files,
        command.assets,
        `${dataRoot}/commands/${command.name}`
      );
    }
  }
};

const emitAgents = (
  ctx: MakiContext,
  plugin: PortablePlugin,
  lua: string[],
  dataRoot: string
): void => {
  for (const agent of plugin.agents) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "agent",
      agent.name,
      "Maki generated a delegation tool backed by maki.agent.session().",
      agent.onUnsupported
    );
    if (tier === "support" || tier === "degrade") {
      lua.push(
        renderAgent(
          agent.name,
          agent.description ?? `Delegate to ${agent.name}.`,
          agent.instructions,
          agent.allowedTools
        )
      );
      emitAssets(ctx.files, agent.assets, `${dataRoot}/agents/${agent.name}`);
    }
  }
};

const emitTools = (
  ctx: MakiContext,
  plugin: PortablePlugin,
  lua: string[],
  dataRoot: string
): void => {
  const glue = toolGlueFiles(plugin);
  const hasToolRuntime = glue.length > 0;
  for (const tool of plugin.tools) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "tool",
      tool.name,
      "Maki registered the portable tool through its native Lua plugin API.",
      tool.onUnsupported
    );
    if (hasToolRuntime && (tier === "support" || tier === "degrade")) {
      lua.push(renderTool(ctx, tool, `${dataRoot}/tool-runner.mjs`));
    }
  }
  if (hasToolRuntime) {
    ctx.files.push(
      ...glue
        .filter((file) => !file.path.endsWith("tools-server.mjs"))
        .map((file) => ({ ...file, path: `${dataRoot}/${file.path}` })),
      {
        contents: toolRunner,
        executable: true,
        path: `${dataRoot}/tool-runner.mjs`,
      }
    );
  }
};

const emitMcpServers = (ctx: MakiContext, plugin: PortablePlugin): void => {
  const mcpServers: string[] = [];
  for (const server of plugin.mcpServers) {
    const tier = recordUnsupported(
      ctx,
      plugin,
      HARNESS,
      "mcp",
      server.name,
      "Maki emitted the server in its native mcp.toml format.",
      server.onUnsupported
    );
    if (tier === "support" || tier === "degrade") {
      mcpServers.push(renderMcpServer(server));
    }
  }
  if (mcpServers.length > 0) {
    ctx.files.push({
      contents: `${mcpServers.join("\n\n")}\n`,
      path: "mcp.toml",
    });
  }
};

export const makiAdapter: HarnessAdapter = {
  displayName: "Maki",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();
    const hooks = collectNativeHooks(ctx, plugin, HARNESS);
    const dataRoot = `soubi/${plugin.config.id}`;
    const lua: string[] = [
      `-- Auto-generated by Soubi for ${plugin.config.id}.`,
    ];

    if (plugin.instructions || ctx.foldedGuidance.length > 0) {
      const tier = recordUnsupported(
        ctx,
        plugin,
        HARNESS,
        "instructions",
        plugin.config.id,
        "Maki injected the portable instructions through a general prompt hint."
      );
      if (tier === "support" || tier === "degrade") {
        lua.push(`maki.api.register_prompt_hint({
  slot = "general",
  content = ${luaString(
    appendFoldedGuidance(
      ctx,
      plugin.instructions?.text ?? "Apply the installed Maki plugin guidance."
    )
  )},
})`);
      }
    }

    emitSkills(ctx, plugin, lua, dataRoot);
    emitCommands(ctx, plugin, lua, dataRoot);
    emitAgents(ctx, plugin, lua, dataRoot);
    emitTools(ctx, plugin, lua, dataRoot);
    lua.push(...hooks.map(renderHook));

    ctx.files.push({
      contents: `${lua.join("\n\n")}\n`,
      path: `plugins/${plugin.config.id}.lua`,
    });

    emitMcpServers(ctx, plugin);
    emitAssets(ctx.files, plugin.assets, dataRoot);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default makiAdapter;
