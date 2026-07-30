import path from "node:path";

import { resolveSource } from "../../sources.js";
import { loadToolSpecs } from "../../tools.js";
import { failUsage } from "../args.js";
import type { CliArgs } from "../args.js";

export const toolsCommand = async (args: CliArgs): Promise<number> => {
  const source = String(args.options.cwd ?? args.positionals[0] ?? ".");
  const resolved = await resolveSource(source);
  try {
    const specs = await loadToolSpecs(resolved.dir);
    const call =
      typeof args.options.call === "string" ? args.options.call : undefined;

    if (!call) {
      console.log(
        `\nTools in ${path.relative(process.cwd(), resolved.dir) || "."}:`
      );
      if (specs.length === 0) {
        console.log("  (none)");
      }
      for (const tool of specs) {
        console.log(
          `  • ${tool.name}${tool.description ? ` — ${tool.description}` : ""}`
        );
      }
      console.log("");
      return 0;
    }

    const tool =
      specs.find(({ name }) => name === call) ??
      failUsage(
        `no tool named "${call}". Available: ${specs.map(({ name }) => name).join(", ") || "(none)"}`
      );
    const execute =
      typeof tool.execute === "function"
        ? tool.execute
        : failUsage(`tool "${call}" has no execute() function.`);
    let toolArgs: Record<string, unknown> = {};
    if (typeof args.options.args === "string") {
      try {
        toolArgs = JSON.parse(args.options.args);
      } catch {
        failUsage("--args must be valid JSON.");
      }
    }
    const output = await execute(toolArgs, {});
    console.log(
      typeof output === "string" ? output : JSON.stringify(output, null, 2)
    );
    return 0;
  } finally {
    await resolved.cleanup();
  }
};
