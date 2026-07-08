import type {
  BuildFailure,
  BuildWarning,
  HarnessAdapter,
  HarnessId,
  OutputFile,
  PortablePlugin,
} from "@soubi/core";

export interface HarnessOutput {
  harness: HarnessId;
  displayName: string;
  excluded: boolean;
  files: OutputFile[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
}

export interface CompileResult {
  pluginId: string;
  outputs: HarnessOutput[];
  warnings: BuildWarning[];
  failures: BuildFailure[];
}

export interface CompileOptions {
  only?: HarnessId[];
}

export function compile(
  plugin: PortablePlugin,
  adapters: HarnessAdapter[],
  options: CompileOptions = {},
): CompileResult {
  const requested = resolveHarnesses(plugin, adapters, options);
  const outputs: HarnessOutput[] = [];
  const allWarnings: BuildWarning[] = [];
  const allFailures: BuildFailure[] = [];

  for (const adapter of adapters) {
    if (!requested.includes(adapter.id)) continue;

    let result;
    try {
      result = adapter.emit(plugin);
    } catch (err) {
      const failure: BuildFailure = {
        severity: "failure",
        harness: adapter.id,
        feature: "instructions",
        subject: plugin.config.id,
        tier: "unsupported-hard",
        message: `adapter threw: ${(err as Error).message}`,
      };
      outputs.push({
        harness: adapter.id,
        displayName: adapter.displayName,
        excluded: true,
        files: [],
        warnings: [],
        failures: [failure],
      });
      allFailures.push(failure);
      continue;
    }

    const excluded = result.failures.length > 0;
    outputs.push({
      harness: adapter.id,
      displayName: adapter.displayName,
      excluded,
      files: excluded ? [] : result.files,
      warnings: result.warnings,
      failures: result.failures,
    });
    allWarnings.push(...result.warnings);
    allFailures.push(...result.failures);
  }

  return {
    pluginId: plugin.config.id,
    outputs,
    warnings: allWarnings,
    failures: allFailures,
  };
}

function resolveHarnesses(
  plugin: PortablePlugin,
  adapters: HarnessAdapter[],
  options: CompileOptions,
): HarnessId[] {
  if (options.only && options.only.length > 0) return options.only;
  if (plugin.config.harnesses && plugin.config.harnesses.length > 0) {
    return plugin.config.harnesses;
  }
  return adapters.map((a) => a.id);
}
