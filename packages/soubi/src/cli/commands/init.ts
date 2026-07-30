import path from "node:path";

import {
  detectPackageManager,
  initPlugin,
  PACKAGE_MANAGERS,
} from "../../init.js";
import { failUsage } from "../args.js";
import type { CliArgs } from "../args.js";

export const initCommand = async (args: CliArgs): Promise<number> => {
  const target = String(args.positionals[0] ?? "my-plugin");
  const rawPackageManager = args.options["package-manager"];
  if (
    rawPackageManager !== undefined &&
    (typeof rawPackageManager !== "string" ||
      !PACKAGE_MANAGERS.includes(
        rawPackageManager as (typeof PACKAGE_MANAGERS)[number]
      ))
  ) {
    failUsage(
      `--package-manager must be one of: ${PACKAGE_MANAGERS.join(", ")}`
    );
  }
  const packageManager =
    typeof rawPackageManager === "string"
      ? (rawPackageManager as (typeof PACKAGE_MANAGERS)[number])
      : detectPackageManager();
  const targetDir = path.resolve(target);

  console.log(
    `\nSoubi init · ${path.relative(process.cwd(), targetDir) || "."}`
  );
  const result = await initPlugin({
    allowExisting: targetDir === process.cwd(),
    force: Boolean(args.options.force),
    git: !args.options["no-git"],
    install: !args.options["no-install"],
    packageManager,
    targetDir,
  });

  for (const file of result.files) {
    console.log(`  + ${file}`);
  }
  for (const file of result.skipped) {
    console.log(`  · ${file} (kept existing)`);
  }
  if (result.gitInitialized) {
    console.log("  ✓ initialized Git");
  }
  if (result.installed) {
    console.log(`  ✓ installed dependencies with ${result.packageManager}`);
  }

  const relativeTarget = path.relative(process.cwd(), result.targetDir);
  let runScript = `${result.packageManager} run build`;
  if (result.packageManager === "pnpm") {
    runScript = "pnpm build";
  } else if (result.packageManager === "yarn") {
    runScript = "yarn build";
  }
  console.log("\n  Next:");
  if (relativeTarget) {
    console.log(`    cd ${relativeTarget}`);
  }
  console.log(`    ${runScript}\n`);
  return 0;
};
