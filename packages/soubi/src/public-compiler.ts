import { register } from "tsx/esm/api";

import { ADAPTERS } from "./adapters.js";
import { compile } from "./compiler/index.js";
import type { CompileOptions, CompileResult } from "./compiler/index.js";
import { scanPlugin } from "./discover/load-plugin.js";

export interface CompileProjectOptions extends CompileOptions {
  fresh?: boolean;
}

let authoredModuleLoaderRegistered = false;

/**
 * Load and compile a Soubi project with the built-in harness adapters.
 *
 * The lower-level scanner, adapter registry, and filesystem writer are
 * intentionally package-private so their contracts can evolve together.
 */
export const compileProject = async (
  rootDir: string,
  options: CompileProjectOptions = {}
): Promise<CompileResult> => {
  if (!authoredModuleLoaderRegistered) {
    register();
    authoredModuleLoaderRegistered = true;
  }
  const plugin = await scanPlugin(rootDir, { fresh: options.fresh });
  return compile(plugin, ADAPTERS, { only: options.only });
};

export type { CompileResult, HarnessOutput } from "./compiler/index.js";
