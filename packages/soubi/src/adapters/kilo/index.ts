import type {
  EmitResult,
  HarnessAdapter,
  PortablePlugin,
} from "../../core/index.js";
import { opencodeAdapter } from "../opencode/index.js";

const HARNESS = "kilo" as const;

const asOpenCodePlugin = function asOpenCodePlugin(
  plugin: PortablePlugin
): PortablePlugin {
  return {
    ...plugin,
    agents: plugin.agents.map((agent) => ({
      ...agent,
      harness: {
        ...agent.harness,
        ...(agent.harness?.kilo ? { opencode: agent.harness.kilo } : {}),
      },
    })),
    config: {
      ...plugin.config,
      harnessDefaults: {
        ...plugin.config.harnessDefaults,
        ...(plugin.config.harnessDefaults?.kilo
          ? { opencode: plugin.config.harnessDefaults.kilo }
          : {}),
      },
    },
    hooks: plugin.hooks.map((hook) => ({
      ...hook,
      harness: {
        ...hook.harness,
        ...(hook.harness?.kilo ? { opencode: hook.harness.kilo } : {}),
      },
    })),
  };
};

const remapMessage = (message: string): string =>
  message.replaceAll(/\bOpenCode\b/gu, "Kilo Code");

const remapPluginModule = (contents: string, pluginId: string): string => {
  const exportMatch = contents.match(
    /export const (?<identifier>[A-Za-z_$][\w$]*): Plugin =/u
  );
  const identifier = exportMatch?.groups?.identifier ?? "SoubiPlugin";
  const generatedModule = contents
    .replaceAll("@opencode-ai/plugin", "@kilocode/plugin")
    .replace(
      `export const ${identifier}: Plugin =`,
      `const ${identifier}: Plugin =`
    );
  return `${generatedModule}\nexport default { id: ${JSON.stringify(
    pluginId
  )}, server: ${identifier} };\n`;
};

export const kiloAdapter: HarnessAdapter = {
  displayName: "Kilo Code CLI",
  emit(plugin: PortablePlugin): EmitResult {
    const emitted = opencodeAdapter.emit(asOpenCodePlugin(plugin));
    return {
      failures: emitted.failures.map((failure) => ({
        ...failure,
        harness: HARNESS,
        message: remapMessage(failure.message),
      })),
      files: emitted.files.flatMap((file) => {
        if (file.path === "aps.json") {
          return [];
        }
        if (file.path === "opencode.json") {
          const config = JSON.parse(file.contents.toString()) as Record<
            string,
            unknown
          >;
          return [
            {
              ...file,
              contents: `${JSON.stringify(
                { ...config, $schema: "https://app.kilo.ai/config.json" },
                null,
                2
              )}\n`,
              path: "kilo.json",
            },
          ];
        }
        if (file.path.startsWith("plugin/")) {
          return [
            {
              ...file,
              contents: remapPluginModule(
                file.contents.toString(),
                plugin.config.id
              ),
              path: `.kilo/${file.path}`,
            },
          ];
        }
        if (
          file.path.startsWith("skills/") ||
          file.path.startsWith("commands/") ||
          file.path.startsWith("agents/")
        ) {
          return [{ ...file, path: `.kilo/${file.path}` }];
        }
        return [file];
      }),
      warnings: emitted.warnings.map((warning) => ({
        ...warning,
        harness: HARNESS,
        message: remapMessage(warning.message),
      })),
    };
  },
  id: HARNESS,
};

export default kiloAdapter;
