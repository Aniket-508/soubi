#!/usr/bin/env -S npx tsx

import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { ADAPTER_BY_ID, ADAPTERS } from "./adapters.js";
import { compile } from "./compiler/index.js";
import type { CompileResult } from "./compiler/index.js";
import { registeredHarnesses, scanPlugin } from "./core/index.js";
import type {
  HarnessAdapter,
  HarnessId,
  PortablePlugin,
} from "./core/index.js";
import { detectPackageManager, initPlugin, PACKAGE_MANAGERS } from "./init.js";
import { formatInstalledPath, resolveInstallTarget } from "./install-layout.js";
import { installPlugin, listInstalled, uninstallPlugin } from "./install.js";
import { rimraf, writeFiles } from "./io.js";
import { portClaudePlugin } from "./port.js";
import { reportCompile } from "./report.js";
import { scaffoldHarness } from "./scaffold.js";
import { resolveSource } from "./sources.js";
import { loadToolSpecs } from "./tools.js";

interface Args {
  command: string;
  positionals: string[];
  options: Record<string, string | boolean>;
}

const fail = (message: string): never => {
  console.error(`soubi: ${message}`);
  process.exit(1);
};

const findMonorepoRoot = (from: string): string => {
  let dir = from;
  for (let i = 0; i < 8; i += 1) {
    if (
      existsSync(path.join(dir, "pnpm-workspace.yaml")) ||
      existsSync(path.join(dir, "turbo.json"))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return from;
};

const parseArgs = (argv: string[]): Args => {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "help";
  const rest = command === "help" && argv[0] !== "help" ? argv : argv.slice(1);
  const options: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i] ?? "";
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) {
      options[key] = true;
    } else {
      options[key] = next;
      i += 1;
    }
  }
  return { command, options, positionals };
};

const loadAdapters = async (cwd: string): Promise<HarnessAdapter[]> => {
  const extensions = [".ts", ".mts", ".js", ".mjs"];
  const candidates = extensions.map((ext) =>
    path.join(cwd, `soubi.adapters${ext}`)
  );
  const existing = candidates.find((c) => existsSync(c));
  if (existing) {
    await import(pathToFileURL(existing).href);
  }
  const extra = registeredHarnesses().filter((a) => !ADAPTER_BY_ID[a.id]);
  return [...ADAPTERS, ...extra];
};

const resolveHarnesses = (
  options: Args["options"],
  adapters: HarnessAdapter[]
): HarnessId[] | undefined => {
  const raw = options.harness;
  if (typeof raw !== "string") {
    return undefined;
  }
  const known = new Set(adapters.map((a) => a.id));
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as HarnessId[];
  for (const id of ids) {
    if (!known.has(id)) {
      fail(
        `unknown harness "${id}". Known: ${adapters.map((a) => a.id).join(", ")}`
      );
    }
  }
  return ids;
};

const loadAndCompile = async (
  options: Args["options"],
  positionals: string[]
): Promise<{
  cwd: string;
  plugin: PortablePlugin;
  result: CompileResult;
  cleanup: () => Promise<void>;
}> => {
  const source = String(options.cwd ?? positionals[0] ?? ".");
  const resolved = await resolveSource(source);
  const cwd = resolved.dir;
  const adapters = await loadAdapters(cwd);
  const plugin = await scanPlugin(cwd, { fresh: Boolean(options.fresh) });
  const only = resolveHarnesses(options, adapters);
  const result = compile(plugin, adapters, only ? { only } : {});
  return { cleanup: resolved.cleanup, cwd, plugin, result };
};

const resolveOut = (cwd: string, options: Args["options"]): string => {
  const out = String(options.out ?? ".soubi-out");
  return path.isAbsolute(out) ? out : path.join(cwd, out);
};

const cmdBuild = async (args: Args): Promise<number> => {
  const { cwd, result, cleanup } = await loadAndCompile(
    args.options,
    args.positionals
  );
  try {
    const outRoot = resolveOut(cwd, args.options);
    const writes = result.outputs
      .filter((o) => !o.excluded)
      .map(async (out) => {
        const dest = path.join(outRoot, out.harness);
        await rimraf(dest);
        await writeFiles(dest, out.files);
      });
    await Promise.all(writes);
    reportCompile(result);
    const written = result.outputs.filter((o) => !o.excluded);
    console.log(
      `  Wrote ${written.length} target(s) to ${path.relative(process.cwd(), outRoot) || "."}/\n`
    );
    return result.failures.length > 0 && args.options.strict ? 1 : 0;
  } finally {
    await cleanup();
  }
};

const cmdInit = async (args: Args): Promise<number> => {
  const target = String(args.positionals[0] ?? "my-plugin");
  const rawPackageManager = args.options["package-manager"];
  if (
    rawPackageManager !== undefined &&
    (typeof rawPackageManager !== "string" ||
      !PACKAGE_MANAGERS.includes(
        rawPackageManager as (typeof PACKAGE_MANAGERS)[number]
      ))
  ) {
    fail(`--package-manager must be one of: ${PACKAGE_MANAGERS.join(", ")}`);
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

const cmdCheck = async (args: Args): Promise<number> => {
  const { result, cleanup } = await loadAndCompile(
    args.options,
    args.positionals
  );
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

const cmdInstall = async (args: Args): Promise<number> => {
  const { plugin, result, cleanup } = await loadAndCompile(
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
      .filter((o) => !o.excluded)
      .map((o) => ({
        dir: resolveInstallTarget(base, o.harness),
        displayName: o.displayName,
        files: o.files,
        harness: o.harness,
      }));

    for (const out of result.outputs) {
      if (out.excluded) {
        console.log(`  ${out.displayName}: skipped (excluded from build)`);
      }
    }

    if (dryRun) {
      for (const t of targets) {
        const targetRelative = path.relative(base, t.dir) || ".";
        console.log(
          `  ${t.displayName} → ${targetRelative.split(path.sep).join("/")}`
        );
        for (const f of t.files) {
          console.log(`      + ${formatInstalledPath(base, t.dir, f.path)}`);
        }
      }
      console.log("");
      return 0;
    }

    const summaries = await installPlugin(base, plugin.config.id, targets);
    for (const s of summaries) {
      console.log(
        `  ${s.displayName} → ${s.dir} (${s.written} written, ${s.merged} merged, ${s.removed} pruned)`
      );
    }
    console.log("");
    return 0;
  } finally {
    await cleanup();
  }
};

const cmdUninstall = async (args: Args): Promise<number> => {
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
  for (const s of summaries) {
    console.log(
      `  ${s.harness} ← ${s.dir} (${s.removed} removed${s.preserved ? `, ${s.preserved} preserved` : ""})`
    );
  }
  console.log("");
  return 0;
};

const cmdTools = async (args: Args): Promise<number> => {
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
      for (const t of specs) {
        console.log(
          `  • ${t.name}${t.description ? ` — ${t.description}` : ""}`
        );
      }
      console.log("");
      return 0;
    }

    const tool = specs.find((t) => t.name === call);
    if (!tool) {
      fail(
        `no tool named "${call}". Available: ${specs.map((t) => t.name).join(", ") || "(none)"}`
      );
      return 1;
    }
    if (typeof tool.execute !== "function") {
      fail(`tool "${call}" has no execute() function.`);
      return 1;
    }
    let toolArgs: Record<string, unknown> = {};
    if (typeof args.options.args === "string") {
      try {
        toolArgs = JSON.parse(args.options.args);
      } catch {
        fail(`--args must be valid JSON.`);
      }
    }
    const out = await tool.execute(toolArgs, {});
    console.log(typeof out === "string" ? out : JSON.stringify(out, null, 2));
    return 0;
  } finally {
    await resolved.cleanup();
  }
};

const cmdPort = async (args: Args): Promise<number> => {
  const [src] = args.positionals;
  if (!src) {
    fail(
      "port requires a source plugin directory: soubi port <dir> [--out <dir>]"
    );
  }
  const srcDir = path.resolve(String(src));
  const outDir = path.resolve(String(args.options.out ?? `${srcDir}-soubi`));
  console.log(
    `\nSoubi port · ${srcDir} → ${path.relative(process.cwd(), outDir) || "."}`
  );
  const { wrote, notes } = await portClaudePlugin(srcDir, outDir);
  for (const w of wrote) {
    console.log(`  + ${w}`);
  }
  for (const n of notes) {
    console.log(`  note: ${n}`);
  }
  console.log(
    `\n  Ported ${wrote.length} file(s). Review, then \`soubi check --cwd ${path.relative(process.cwd(), outDir) || "."}\`.\n`
  );
  return 0;
};

const cmdAddHarness = async (args: Args): Promise<number> => {
  const [id] = args.positionals;
  if (!id) {
    fail(
      'add-harness requires an id: soubi add-harness <id> [--name "Display Name"]'
    );
    return 1;
  }
  const displayName =
    typeof args.options.name === "string"
      ? args.options.name
      : id.charAt(0).toUpperCase() + id.slice(1);
  const monorepoRoot = findMonorepoRoot(process.cwd());
  const result = await scaffoldHarness(monorepoRoot, String(id), displayName);
  console.log(`\nSoubi add-harness · ${id} (${displayName})`);
  for (const w of result.wrote) {
    console.log(`  + ${w}`);
  }
  console.log("\n  Next steps:");
  for (const s of result.nextSteps) {
    console.log(`    - ${s}`);
  }
  console.log("");
  return 0;
};

const cmdDev = async (args: Args): Promise<number> => {
  const cwd = path.resolve(
    String(args.options.cwd ?? args.positionals[0] ?? ".")
  );
  const outRoot = resolveOut(cwd, args.options);
  const doInstall = Boolean(args.options.install);
  const adapters = await loadAdapters(cwd);

  const run = async () => {
    try {
      const plugin = await scanPlugin(cwd, { fresh: true });
      const only = resolveHarnesses(args.options, adapters);
      const result = compile(plugin, adapters, only ? { only } : {});
      const writes = result.outputs
        .filter((o) => !o.excluded)
        .map(async (out) => {
          const dest = path.join(outRoot, out.harness);
          await rimraf(dest);
          await writeFiles(dest, out.files);
          if (doInstall) {
            await installPlugin(cwd, plugin.config.id, [
              {
                dir: resolveInstallTarget(cwd, out.harness),
                displayName: out.displayName,
                files: out.files,
                harness: out.harness,
              },
            ]);
          }
        });
      await Promise.all(writes);
      const built = result.outputs.filter((o) => !o.excluded).length;
      const time = new Date().toLocaleTimeString();
      console.log(
        `[${time}] rebuilt ${built} target(s), ${result.warnings.length} warning(s), ${result.failures.length} failure(s)`
      );
    } catch (error) {
      console.error(`[dev] build error: ${(error as Error).message}`);
    }
  };

  console.log(
    `Soubi dev · watching ${path.relative(process.cwd(), cwd) || "."} → ${path.relative(process.cwd(), outRoot)}/`
  );
  await run();

  let timer: NodeJS.Timeout | null = null;
  const debounced = () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(run, 150);
  };

  const { watch } = await import("node:fs");
  watch(cwd, { recursive: true }, (_event, filename) => {
    if (
      filename &&
      (filename.includes(".soubi-out") || filename.startsWith("."))
    ) {
      return;
    }
    debounced();
  });

  console.log("Watching for changes… (Ctrl-C to stop)");
  process.stdin.resume();
  return 0;
};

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
Harnesses: ${ADAPTERS.map((a) => a.id).join(", ")}
`);
};

const main = async (): Promise<void> => {
  const args = parseArgs(process.argv.slice(2));
  let code = 0;
  switch (args.command) {
    case "init": {
      code = await cmdInit(args);
      break;
    }
    case "build": {
      code = await cmdBuild(args);
      break;
    }
    case "check": {
      code = await cmdCheck(args);
      break;
    }
    case "install": {
      code = await cmdInstall(args);
      break;
    }
    case "uninstall": {
      code = await cmdUninstall(args);
      break;
    }
    case "tools": {
      code = await cmdTools(args);
      break;
    }
    case "port": {
      code = await cmdPort(args);
      break;
    }
    case "add-harness": {
      code = await cmdAddHarness(args);
      break;
    }
    case "dev": {
      code = await cmdDev(args);
      break;
    }
    case "help":
    case "--help":
    case "-h": {
      help();
      break;
    }
    default: {
      console.error(`soubi: unknown command "${args.command}"`);
      help();
      code = 1;
    }
  }
  process.exit(code);
};

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
