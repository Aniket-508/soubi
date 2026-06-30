/**
 * The Soubi compiler.
 *
 * Takes a `PortablePlugin` and a set of harness adapters, runs each adapter's
 * `emit()`, and aggregates the results. The key rule, replacing ap-sdk's single
 * ambiguous "warn and keep going":
 *
 *   - `drop` / `degrade` produce `BuildWarning`s but the target still builds.
 *   - any `unsupported-hard` `BuildFailure` excludes that *whole target* from
 *     the build, with the named reason(s) preserved. Other targets are
 *     unaffected — one harness opting out never blocks the rest.
 *
 * `check` (in the CLI) uses the same data to report *every* problem across
 * *every* target at once, ap-sdk-style, instead of stopping at the first.
 */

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
  /** True when an unsupported-hard failure excluded this target. */
  excluded: boolean;
  /** Files to write (empty when excluded). */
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
  /** Restrict the build to these harnesses (defaults to every adapter given). */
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
      // An adapter that throws is treated as a hard failure for that target,
      // never a crash of the whole build.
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
