import type {
  BuildFailure,
  BuildWarning,
  HarnessAdapter,
  HarnessId,
  OutputFile,
  PortablePlugin,
} from "../core/index.js";
import { normalizeArtifactPath } from "../core/paths.js";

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

const normalizeOutputFiles = (files: OutputFile[]): OutputFile[] => {
  const normalized = files.map((file) => ({
    ...file,
    path: normalizeArtifactPath(file.path),
  }));
  const paths = new Set<string>();
  for (const file of normalized) {
    if (paths.has(file.path)) {
      throw new Error(`adapter emitted duplicate artifact path "${file.path}"`);
    }
    paths.add(file.path);
  }
  return normalized;
};

const resolveHarnesses = (
  plugin: PortablePlugin,
  adapters: HarnessAdapter[],
  options: CompileOptions
): HarnessId[] => {
  if (options.only && options.only.length > 0) {
    return options.only;
  }
  if (plugin.config.harnesses && plugin.config.harnesses.length > 0) {
    return plugin.config.harnesses;
  }
  return adapters.map((a) => a.id);
};

export const compile = (
  plugin: PortablePlugin,
  adapters: HarnessAdapter[],
  options: CompileOptions = {}
): CompileResult => {
  const requested = resolveHarnesses(plugin, adapters, options);
  const outputs: HarnessOutput[] = [];
  const allWarnings: BuildWarning[] = [];
  const allFailures: BuildFailure[] = [];

  for (const adapter of adapters) {
    if (!requested.includes(adapter.id)) {
      continue;
    }

    let result: ReturnType<HarnessAdapter["emit"]>;
    try {
      result = adapter.emit(plugin);
      const harnessFiles =
        plugin.config.harnessDefaults?.[adapter.id]?.files ?? [];
      result = {
        ...result,
        files: normalizeOutputFiles([
          ...result.files,
          ...harnessFiles.map((file) => ({
            contents: file.contents,
            path: file.path,
            ...(file.executable ? { executable: true } : {}),
          })),
        ]),
      };
    } catch (error) {
      const failure: BuildFailure = {
        feature: "instructions",
        harness: adapter.id,
        message: `adapter threw: ${(error as Error).message}`,
        severity: "failure",
        subject: plugin.config.id,
        tier: "unsupported-hard",
      };
      outputs.push({
        displayName: adapter.displayName,
        excluded: true,
        failures: [failure],
        files: [],
        harness: adapter.id,
        warnings: [],
      });
      allFailures.push(failure);
      continue;
    }

    const excluded = result.failures.length > 0;
    outputs.push({
      displayName: adapter.displayName,
      excluded,
      failures: result.failures,
      files: excluded ? [] : result.files,
      harness: adapter.id,
      warnings: result.warnings,
    });
    allWarnings.push(...result.warnings);
    allFailures.push(...result.failures);
  }

  return {
    failures: allFailures,
    outputs,
    pluginId: plugin.config.id,
    warnings: allWarnings,
  };
};
