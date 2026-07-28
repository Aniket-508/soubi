import type {
  EmitResult,
  HarnessAdapter,
  PortablePlugin,
} from "../../core/index.js";
import { piAdapter } from "../pi/index.js";

const HARNESS = "omp" as const;

const asPiPlugin = function asPiPlugin(plugin: PortablePlugin): PortablePlugin {
  return {
    ...plugin,
    agents: plugin.agents.map((agent) => ({
      ...agent,
      harness: {
        ...agent.harness,
        ...(agent.harness?.omp ? { pi: agent.harness.omp } : {}),
      },
      onUnsupported: agent.onUnsupported ?? "degrade",
    })),
    config: {
      ...plugin.config,
      harnessDefaults: {
        ...plugin.config.harnessDefaults,
        ...(plugin.config.harnessDefaults?.omp
          ? { pi: plugin.config.harnessDefaults.omp }
          : {}),
      },
    },
    hooks: plugin.hooks.map((hook) => ({
      ...hook,
      harness: {
        ...hook.harness,
        ...(hook.harness?.omp ? { pi: hook.harness.omp } : {}),
      },
    })),
  };
};

const remapMessage = (message: string): string =>
  message.replaceAll(/\bPi\b/gu, "OMP");

export const ompAdapter: HarnessAdapter = {
  displayName: "OMP",
  emit(plugin: PortablePlugin): EmitResult {
    const emitted = piAdapter.emit(asPiPlugin(plugin));
    return {
      failures: emitted.failures.map((failure) => ({
        ...failure,
        harness: HARNESS,
        message: remapMessage(failure.message),
      })),
      files: emitted.files.map((file) => {
        if (file.path === "package.json") {
          const manifest = JSON.parse(file.contents.toString()) as Record<
            string,
            unknown
          > & { pi?: unknown };
          const omp = manifest.pi;
          delete manifest.pi;
          return {
            ...file,
            contents: `${JSON.stringify(
              {
                ...manifest,
                keywords: ["omp-package"],
                omp,
              },
              null,
              2
            )}\n`,
          };
        }
        if (file.path === "extension.ts") {
          return {
            ...file,
            contents: file.contents
              .toString()
              .replaceAll('"pi"', '"omp"')
              .replaceAll("soubiPiExtension", "soubiOmpExtension"),
          };
        }
        return file;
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

export default ompAdapter;
