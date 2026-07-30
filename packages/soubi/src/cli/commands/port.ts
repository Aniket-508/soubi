import path from "node:path";

import { portClaudePlugin } from "../../port.js";
import { failUsage } from "../args.js";
import type { CliArgs } from "../args.js";

export const portCommand = async (args: CliArgs): Promise<number> => {
  const source =
    args.positionals[0] ??
    failUsage(
      "port requires a source plugin directory: soubi port <dir> [--out <dir>]"
    );
  const sourceDir = path.resolve(source);
  const outDir = path.resolve(String(args.options.out ?? `${sourceDir}-soubi`));
  console.log(
    `\nSoubi port · ${sourceDir} → ${path.relative(process.cwd(), outDir) || "."}`
  );
  const { notes, wrote } = await portClaudePlugin(sourceDir, outDir);
  for (const file of wrote) {
    console.log(`  + ${file}`);
  }
  for (const note of notes) {
    console.log(`  note: ${note}`);
  }
  console.log(
    `\n  Ported ${wrote.length} file(s). Review, then \`soubi check --cwd ${path.relative(process.cwd(), outDir) || "."}\`.\n`
  );
  return 0;
};
