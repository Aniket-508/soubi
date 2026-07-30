import { watch } from "node:fs";
import path from "node:path";

import { resolveInstallTarget } from "../../install-layout.js";
import { installPlugin } from "../../install/index.js";
import type { CliArgs } from "../args.js";
import {
  compileDirectory,
  resolveOut,
  writeCompiledOutputs,
} from "../project.js";

export const devCommand = async (args: CliArgs): Promise<number> => {
  const cwd = path.resolve(
    String(args.options.cwd ?? args.positionals[0] ?? ".")
  );
  const outRoot = resolveOut(cwd, args.options);
  const shouldInstall = Boolean(args.options.install);

  const rebuild = async (): Promise<void> => {
    try {
      const { plugin, result } = await compileDirectory(
        cwd,
        args.options,
        true
      );
      await writeCompiledOutputs(cwd, result, args.options);
      const outputs = result.outputs.filter(({ excluded }) => !excluded);
      if (shouldInstall) {
        await installPlugin(
          cwd,
          plugin.config.id,
          outputs.map((output) => ({
            dir: resolveInstallTarget(cwd, output.harness),
            displayName: output.displayName,
            files: output.files,
            harness: output.harness,
          }))
        );
      }
      console.log(
        `[${new Date().toLocaleTimeString()}] rebuilt ${outputs.length} target(s), ${result.warnings.length} warning(s), ${result.failures.length} failure(s)`
      );
    } catch (error) {
      console.error(`[dev] build error: ${(error as Error).message}`);
    }
  };

  console.log(
    `Soubi dev · watching ${path.relative(process.cwd(), cwd) || "."} → ${path.relative(process.cwd(), outRoot)}/`
  );
  await rebuild();

  let timer: NodeJS.Timeout | undefined;
  watch(cwd, { recursive: true }, (_event, filename) => {
    if (
      filename &&
      (filename.includes(".soubi-out") || filename.startsWith("."))
    ) {
      return;
    }
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(rebuild, 150);
  });

  console.log("Watching for changes… (Ctrl-C to stop)");
  process.stdin.resume();
  return 0;
};
