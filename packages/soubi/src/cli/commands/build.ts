import path from "node:path";

import { reportCompile } from "../../report.js";
import type { CliArgs } from "../args.js";
import { loadProject, writeCompiledOutputs } from "../project.js";

export const buildCommand = async (args: CliArgs): Promise<number> => {
  const { cleanup, cwd, result } = await loadProject(
    args.options,
    args.positionals
  );
  try {
    const outRoot = await writeCompiledOutputs(cwd, result, args.options);
    reportCompile(result);
    const written = result.outputs.filter(({ excluded }) => !excluded);
    console.log(
      `  Wrote ${written.length} target(s) to ${path.relative(process.cwd(), outRoot) || "."}/\n`
    );
    return result.failures.length > 0 && args.options.strict ? 1 : 0;
  } finally {
    await cleanup();
  }
};
