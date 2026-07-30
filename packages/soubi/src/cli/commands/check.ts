import { reportCompile } from "../../report.js";
import type { CliArgs } from "../args.js";
import { loadProject } from "../project.js";

export const checkCommand = async (args: CliArgs): Promise<number> => {
  const { cleanup, result } = await loadProject(args.options, args.positionals);
  try {
    reportCompile(result);
    if (result.failures.length === 0 && result.warnings.length === 0) {
      console.log("  No problems found.\n");
    }
    return result.failures.length > 0 ? 1 : 0;
  } finally {
    await cleanup();
  }
};
