import { emitAssets, recordUnsupported } from "../../core/index.js";
import type {
  EmitResult,
  HarnessAdapter,
  OnUnsupported,
  PortablePlugin,
} from "../../core/index.js";
import { createAdapterContext } from "../shared/markdown.js";

const HARNESS = "herdr" as const;

interface HerdrAction {
  content: string;
  description: string;
  id: string;
  label: string;
}

const quoted = (value: string): string => JSON.stringify(value);

const addReadableAction = (
  actions: HerdrAction[],
  ctx: ReturnType<typeof createAdapterContext>,
  plugin: PortablePlugin,
  feature: "instructions" | "skill" | "command" | "agent",
  id: string,
  label: string,
  description: string,
  content: string,
  onUnsupported?: OnUnsupported
): void => {
  const tier = recordUnsupported(
    ctx,
    plugin,
    HARNESS,
    feature,
    id,
    `Herdr is a terminal multiplexer rather than an LLM plugin host; "${id}" was emitted as a readable plugin action.`,
    onUnsupported
  );
  if (tier === "support" || tier === "degrade") {
    actions.push({ content, description, id: `${feature}-${id}`, label });
  }
};

const renderManifest = (
  plugin: PortablePlugin,
  actions: HerdrAction[]
): string => {
  const lines = [
    `id = ${quoted(plugin.config.id)}`,
    `name = ${quoted(plugin.config.id)}`,
    `version = ${quoted(plugin.config.version ?? "0.0.0")}`,
    'min_herdr_version = "0.7.0"',
  ];
  if (plugin.config.description) {
    lines.push(`description = ${quoted(plugin.config.description)}`);
  }
  for (const action of actions) {
    lines.push(
      "",
      "[[actions]]",
      `id = ${quoted(action.id)}`,
      `label = ${quoted(action.label)}`,
      `description = ${quoted(action.description)}`,
      `command = ["node", "index.js", "show", ${quoted(action.id)}]`
    );
  }
  return `${lines.join("\n")}\n`;
};

const renderScript = (actions: HerdrAction[]): string => {
  const content = Object.fromEntries(
    actions.map((action) => [action.id, action.content])
  );
  return `#!/usr/bin/env node
const content = ${JSON.stringify(content, null, 2)};
const [, , operation, id] = process.argv;

if (operation !== "show" || !Object.hasOwn(content, id)) {
  console.error("Usage: node index.js show <action-id>");
  process.exitCode = 1;
} else {
  process.stdout.write(\`\${content[id]}\\n\`);
}
`;
};

export const herdrAdapter: HarnessAdapter = {
  displayName: "Herdr",
  emit(plugin: PortablePlugin): EmitResult {
    const ctx = createAdapterContext();
    const actions: HerdrAction[] = [];
    const root = `.herdr/plugins/${plugin.config.id}`;

    if (plugin.instructions) {
      addReadableAction(
        actions,
        ctx,
        plugin,
        "instructions",
        plugin.config.id,
        `${plugin.config.id} instructions`,
        "Show the portable project instructions.",
        plugin.instructions.text
      );
    }
    for (const skill of plugin.skills) {
      addReadableAction(
        actions,
        ctx,
        plugin,
        "skill",
        skill.name,
        `Skill: ${skill.name}`,
        skill.description ?? `Show the ${skill.name} skill.`,
        skill.instructions,
        skill.onUnsupported
      );
    }
    for (const command of plugin.commands) {
      addReadableAction(
        actions,
        ctx,
        plugin,
        "command",
        command.name,
        `Prompt: ${command.name}`,
        command.description ?? `Show the ${command.name} prompt.`,
        command.instructions,
        command.onUnsupported
      );
    }
    for (const agent of plugin.agents) {
      addReadableAction(
        actions,
        ctx,
        plugin,
        "agent",
        agent.name,
        `Agent: ${agent.name}`,
        agent.description ?? `Show the ${agent.name} agent definition.`,
        agent.instructions,
        agent.onUnsupported
      );
    }

    for (const hook of plugin.hooks) {
      recordUnsupported(
        ctx,
        plugin,
        HARNESS,
        "hook",
        hook.id,
        "Soubi lifecycle hooks do not safely map to Herdr multiplexer events.",
        hook.onUnsupported
      );
    }
    for (const server of plugin.mcpServers) {
      recordUnsupported(
        ctx,
        plugin,
        HARNESS,
        "mcp",
        server.name,
        "Herdr is not an MCP client; the server was not emitted.",
        server.onUnsupported
      );
    }
    for (const tool of plugin.tools) {
      recordUnsupported(
        ctx,
        plugin,
        HARNESS,
        "tool",
        tool.name,
        "Herdr actions are not model-callable tools; the tool was not emitted.",
        tool.onUnsupported
      );
    }

    ctx.files.push(
      {
        contents: renderManifest(plugin, actions),
        path: `${root}/herdr-plugin.toml`,
      },
      {
        contents: renderScript(actions),
        executable: true,
        path: `${root}/index.js`,
      }
    );
    emitAssets(ctx.files, plugin.assets, root);

    return {
      failures: ctx.failures,
      files: ctx.files,
      warnings: ctx.warnings,
    };
  },
  id: HARNESS,
};

export default herdrAdapter;
