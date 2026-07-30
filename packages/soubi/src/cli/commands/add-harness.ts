import { existsSync } from "node:fs";
import path from "node:path";

import { scaffoldHarness } from "../../scaffold.js";
import { failUsage } from "../args.js";
import type { CliArgs } from "../args.js";

const findMonorepoRoot = (from: string): string => {
  let directory = from;
  for (let depth = 0; depth < 8; depth += 1) {
    if (
      existsSync(path.join(directory, "pnpm-workspace.yaml")) ||
      existsSync(path.join(directory, "turbo.json"))
    ) {
      return directory;
    }
    const parent = path.dirname(directory);
    if (parent === directory) {
      break;
    }
    directory = parent;
  }
  return from;
};

export const addHarnessCommand = async (args: CliArgs): Promise<number> => {
  const id =
    args.positionals[0] ??
    failUsage(
      'add-harness requires an id: soubi add-harness <id> [--name "Display Name"]'
    );
  const displayName =
    typeof args.options.name === "string"
      ? args.options.name
      : id.charAt(0).toUpperCase() + id.slice(1);
  const monorepoRoot = findMonorepoRoot(process.cwd());
  const result = await scaffoldHarness(monorepoRoot, id, displayName);
  console.log(`\nSoubi add-harness · ${id} (${displayName})`);
  for (const file of result.wrote) {
    console.log(`  + ${file}`);
  }
  console.log("\n  Next steps:");
  for (const step of result.nextSteps) {
    console.log(`    - ${step}`);
  }
  console.log("");
  return 0;
};
