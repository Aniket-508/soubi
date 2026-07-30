import { ADAPTERS } from "../adapters.js";
import { ProjectDiscoveryError } from "../discover/manifest.js";
import { CliUsageError, parseArgs } from "./args.js";
import { addHarnessCommand } from "./commands/add-harness.js";
import { buildCommand } from "./commands/build.js";
import { checkCommand } from "./commands/check.js";
import { devCommand } from "./commands/dev.js";
import { initCommand } from "./commands/init.js";
import { installCommand, uninstallCommand } from "./commands/install.js";
import { portCommand } from "./commands/port.js";
import { toolsCommand } from "./commands/tools.js";

const help = (): void => {
  console.log(`
Soubi — compile one plugin definition to many agent harnesses.

Usage:
  soubi init        [dir] [--package-manager npm|pnpm|yarn|bun] [--no-install] [--no-git] [--force]
  soubi build       [source] [--out <dir>] [--harness a,b] [--strict]
  soubi check       [source] [--harness a,b]
  soubi install     [source] [--dest <dir>] [--harness a,b] [--global] [--dry-run]
  soubi uninstall   [--id <plugin>] [source] [--dest <dir>] [--global]
  soubi tools       [source] [--call <name>] [--args '<json>']
  soubi port        <source> [--out <dir>]
  soubi add-harness <id> [--name "Display Name"]
  soubi dev         [source] [--out <dir>] [--harness a,b] [--install]

source: local path (default "."), owner/repo, github:owner/repo, or npm:pkg
Harnesses: ${ADAPTERS.map(({ id }) => id).join(", ")}
`);
};

const dispatch = (argv: string[]): Promise<number> => {
  const args = parseArgs(argv);
  switch (args.command) {
    case "init": {
      return initCommand(args);
    }
    case "build": {
      return buildCommand(args);
    }
    case "check": {
      return checkCommand(args);
    }
    case "install": {
      return installCommand(args);
    }
    case "uninstall": {
      return uninstallCommand(args);
    }
    case "tools": {
      return toolsCommand(args);
    }
    case "port": {
      return portCommand(args);
    }
    case "add-harness": {
      return addHarnessCommand(args);
    }
    case "dev": {
      return devCommand(args);
    }
    case "help":
    case "--help":
    case "-h": {
      help();
      return Promise.resolve(0);
    }
    default: {
      console.error(`soubi: unknown command "${args.command}"`);
      help();
      return Promise.resolve(1);
    }
  }
};

export const runCli = async (argv: string[]): Promise<number> => {
  try {
    return await dispatch(argv);
  } catch (error) {
    if (error instanceof ProjectDiscoveryError) {
      for (const diagnostic of error.diagnostics) {
        console.error(
          `soubi: ${diagnostic.severity} ${diagnostic.code} at ${diagnostic.sourcePath}: ${diagnostic.message}`
        );
      }
      return 1;
    }
    if (error instanceof CliUsageError) {
      console.error(`soubi: ${error.message}`);
      return 1;
    }
    console.error(error);
    return 1;
  }
};
