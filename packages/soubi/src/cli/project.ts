import path from "node:path";

import { ADAPTERS } from "../adapters.js";
import { compile } from "../compiler/index.js";
import type { CompileResult } from "../compiler/index.js";
import type { HarnessId, PortablePlugin } from "../core/index.js";
import { scanPlugin } from "../discover/load-plugin.js";
import { rimraf, writeFiles } from "../io.js";
import { resolveSource } from "../sources.js";
import { failUsage } from "./args.js";
import type { CliArgs } from "./args.js";

export interface LoadedProject {
  cleanup: () => Promise<void>;
  cwd: string;
  plugin: PortablePlugin;
  result: CompileResult;
}

export const resolveHarnesses = (
  options: CliArgs["options"]
): HarnessId[] | undefined => {
  const raw = options.harness;
  if (typeof raw !== "string") {
    return undefined;
  }
  const known = new Set(ADAPTERS.map(({ id }) => id));
  const ids = raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  for (const id of ids) {
    if (!known.has(id as HarnessId)) {
      failUsage(
        `unknown harness "${id}". Known: ${ADAPTERS.map(({ id: knownId }) => knownId).join(", ")}`
      );
    }
  }
  return ids as HarnessId[];
};

export const compileDirectory = async (
  cwd: string,
  options: CliArgs["options"],
  fresh = false
): Promise<{ plugin: PortablePlugin; result: CompileResult }> => {
  const plugin = await scanPlugin(cwd, { fresh });
  const only = resolveHarnesses(options);
  const result = compile(plugin, ADAPTERS, only ? { only } : {});
  return { plugin, result };
};

export const loadProject = async (
  options: CliArgs["options"],
  positionals: string[]
): Promise<LoadedProject> => {
  const source = String(options.cwd ?? positionals[0] ?? ".");
  const resolved = await resolveSource(source);
  try {
    const compiled = await compileDirectory(
      resolved.dir,
      options,
      Boolean(options.fresh)
    );
    return {
      cleanup: resolved.cleanup,
      cwd: resolved.dir,
      ...compiled,
    };
  } catch (error) {
    await resolved.cleanup();
    throw error;
  }
};

export const resolveOut = (
  cwd: string,
  options: CliArgs["options"]
): string => {
  const out = String(options.out ?? ".soubi-out");
  return path.isAbsolute(out) ? out : path.join(cwd, out);
};

export const writeCompiledOutputs = async (
  cwd: string,
  result: CompileResult,
  options: CliArgs["options"]
): Promise<string> => {
  const outRoot = resolveOut(cwd, options);
  await Promise.all(
    result.outputs
      .filter(({ excluded }) => !excluded)
      .map(async (output) => {
        const destination = path.join(outRoot, output.harness);
        await rimraf(destination);
        await writeFiles(destination, output.files);
      })
  );
  return outRoot;
};
