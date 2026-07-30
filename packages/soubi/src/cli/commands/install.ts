import os from "node:os";
import path from "node:path";

import { scanPlugin } from "../../discover/load-plugin.js";
import {
  formatInstalledPath,
  resolveInstallTarget,
} from "../../install-layout.js";
import {
  installPlugin,
  listInstalled,
  uninstallPlugin,
} from "../../install/index.js";
import { resolveSource } from "../../sources.js";
import type { CliArgs } from "../args.js";
import { loadProject } from "../project.js";

export const installCommand = async (args: CliArgs): Promise<number> => {
  const { cleanup, plugin, result } = await loadProject(
    args.options,
    args.positionals
  );
  try {
    const dryRun = Boolean(args.options["dry-run"]);
    const global = Boolean(args.options.global);
    const base = global
      ? os.homedir()
      : path.resolve(String(args.options.dest ?? "."));

    console.log(
      `\nSoubi install${dryRun ? " (dry-run)" : ""} · ${plugin.config.id} → ${global ? "~ (global)" : path.relative(process.cwd(), base) || "."}`
    );

    const targets = result.outputs
      .filter(({ excluded }) => !excluded)
      .map((output) => ({
        dir: resolveInstallTarget(base, output.harness),
        displayName: output.displayName,
        files: output.files,
        harness: output.harness,
      }));

    for (const output of result.outputs) {
      if (output.excluded) {
        console.log(`  ${output.displayName}: skipped (excluded from build)`);
      }
    }

    if (dryRun) {
      for (const target of targets) {
        const targetRelative = path.relative(base, target.dir) || ".";
        console.log(
          `  ${target.displayName} → ${targetRelative.split(path.sep).join("/")}`
        );
        for (const file of target.files) {
          console.log(
            `      + ${formatInstalledPath(base, target.dir, file.path)}`
          );
        }
      }
      console.log("");
      return 0;
    }

    const summaries = await installPlugin(base, plugin.config.id, targets);
    for (const summary of summaries) {
      console.log(
        `  ${summary.displayName} → ${summary.dir} (${summary.written} written, ${summary.merged} merged, ${summary.removed} pruned)`
      );
    }
    console.log("");
    return 0;
  } finally {
    await cleanup();
  }
};

export const uninstallCommand = async (args: CliArgs): Promise<number> => {
  const global = Boolean(args.options.global);
  const base = global
    ? os.homedir()
    : path.resolve(String(args.options.dest ?? "."));
  let id = typeof args.options.id === "string" ? args.options.id : undefined;
  if (!id) {
    const source = String(args.options.cwd ?? args.positionals[0] ?? ".");
    const resolved = await resolveSource(source);
    try {
      const plugin = await scanPlugin(resolved.dir);
      ({ id } = plugin.config);
    } finally {
      await resolved.cleanup();
    }
  }
  console.log(
    `\nSoubi uninstall · ${id} ← ${global ? "~ (global)" : path.relative(process.cwd(), base) || "."}`
  );
  const summaries = await uninstallPlugin(base, id);
  if (summaries.length === 0) {
    const installed = await listInstalled(base);
    console.log(
      `  Nothing to remove for "${id}".${
        installed.length ? ` Installed: ${installed.join(", ")}` : ""
      }`
    );
    console.log("");
    return 0;
  }
  for (const summary of summaries) {
    console.log(
      `  ${summary.harness} ← ${summary.dir} (${summary.removed} removed${summary.preserved ? `, ${summary.preserved} preserved` : ""})`
    );
  }
  console.log("");
  return 0;
};
