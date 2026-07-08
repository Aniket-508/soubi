#!/usr/bin/env -S npx tsx
/**
 * Soubi CLI.
 *
 *   soubi build       [source] [--out <dir>] [--harness a,b] [--strict]
 *   soubi check       [source] [--harness a,b]
 *   soubi install     [source] [--dest <dir>] [--harness a,b] [--global] [--dry-run]
 *   soubi uninstall   [--id <plugin>] [--dest <dir>] [--global]
 *   soubi tools       [source] [--call <name>] [--args <json>]
 *   soubi port        <source> [--out <dir>]
 *   soubi add-harness <id> [--name "<Display Name>"]
 *   soubi dev         [--cwd <dir>] [--out <dir>] [--harness a,b] [--install]
 *
 * `source` may be a local path (default "."), `owner/repo`, `github:owner/repo`,
 * or `npm:pkg`. `build` writes `.soubi-out/<harness>/`; `check` reports every
 * problem across every target without writing; `install` merges compiled
 * artifacts non-destructively and records a manifest for clean `uninstall`.
 */

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync, promises as fs } from "node:fs";

import {
  registeredHarnesses,
  scanPlugin,
  type HarnessAdapter,
  type HarnessId,
  type PortablePlugin,
} from "@soubi/core";
import { compile, type CompileResult } from "@soubi/compiler";

import { ADAPTERS, ADAPTER_BY_ID, INSTALL_DIRS } from "./adapters.js";
import { writeFiles, rimraf } from "./io.js";
import { reportCompile } from "./report.js";
import { installPlugin, uninstallPlugin, listInstalled } from "./install.js";
import { resolveSource } from "./sources.js";
import { loadToolSpecs } from "./tools.js";
import { portClaudePlugin } from "./port.js";
import { scaffoldHarness } from "./scaffold.js";

interface Args {
  command: string;
  positionals: string[];
  options: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "help";
  const rest = command === "help" && argv[0] !== "help" ? argv : argv.slice(1);
  const options: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!;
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
      i++;
    }
  }
  return { command, positionals, options };
}

/**
 * Merge built-in adapters with any registered via a project's optional
 * `soubi.adapters.ts` (which calls `registerHarness`).
 */
async function loadAdapters(cwd: string): Promise<HarnessAdapter[]> {
  for (const ext of [".ts", ".mts", ".js", ".mjs"]) {
    const file = path.join(cwd, `soubi.adapters${ext}`);
    try {
      await fs.access(file);
      await import(pathToFileURL(file).href);
      break;
    } catch {
      /* none, or import side-effect already ran */
    }
  }
  const extra = registeredHarnesses().filter((a) => !ADAPTER_BY_ID[a.id]);
  return [...ADAPTERS, ...extra];
}

function resolveHarnesses(
  options: Args["options"],
  adapters: HarnessAdapter[],
): HarnessId[] | undefined {
  const raw = options.harness;
  if (typeof raw !== "string") return undefined;
  const known = new Set(adapters.map((a) => a.id));
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as HarnessId[];
  for (const id of ids) {
    if (!known.has(id)) {
      fail(`unknown harness "${id}". Known: ${adapters.map((a) => a.id).join(", ")}`);
    }
  }
  return ids;
}

function installDirFor(harness: string): string {
  return INSTALL_DIRS[harness as HarnessId] ?? `.${harness}`;
}

async function loadAndCompile(
  options: Args["options"],
  positionals: string[],
): Promise<{
  cwd: string;
  plugin: PortablePlugin;
  result: CompileResult;
  cleanup: () => Promise<void>;
}> {
  const source = String(options.cwd ?? positionals[0] ?? ".");
  const resolved = await resolveSource(source);
  const cwd = resolved.dir;
  const adapters = await loadAdapters(cwd);
  const plugin = await scanPlugin(cwd, { fresh: Boolean(options.fresh) });
  const only = resolveHarnesses(options, adapters);
  const result = compile(plugin, adapters, only ? { only } : {});
  return { cwd, plugin, result, cleanup: resolved.cleanup };
}

/** Resolve `--out` relative to the plugin dir (absolute paths pass through). */
function resolveOut(cwd: string, options: Args["options"]): string {
  const out = String(options.out ?? ".soubi-out");
  return path.isAbsolute(out) ? out : path.join(cwd, out);
}

/* -------------------------------------------------------------------------- */
/*  build                                                                     */
/* -------------------------------------------------------------------------- */

async function cmdBuild(args: Args): Promise<number> {
  const { cwd, result, cleanup } = await loadAndCompile(args.options, args.positionals);
  try {
    const outRoot = resolveOut(cwd, args.options);
    for (const out of result.outputs) {
      if (out.excluded) continue;
      const dest = path.join(outRoot, out.harness);
      await rimraf(dest);
      await writeFiles(dest, out.files);
    }
    reportCompile(result);
    const written = result.outputs.filter((o) => !o.excluded);
    console.log(
      `  Wrote ${written.length} target(s) to ${path.relative(process.cwd(), outRoot) || "."}/\n`,
    );
    return result.failures.length > 0 && args.options.strict ? 1 : 0;
  } finally {
    await cleanup();
  }
}

/* -------------------------------------------------------------------------- */
/*  check                                                                     */
/* -------------------------------------------------------------------------- */

async function cmdCheck(args: Args): Promise<number> {
  const { result, cleanup } = await loadAndCompile(args.options, args.positionals);
  try {
    reportCompile(result);
    if (result.failures.length === 0 && result.warnings.length === 0) {
      console.log("  No problems found.\n");
    }
    return result.failures.length > 0 ? 1 : 0;
  } finally {
    await cleanup();
  }
}

/* -------------------------------------------------------------------------- */
/*  install                                                                   */
/* -------------------------------------------------------------------------- */

async function cmdInstall(args: Args): Promise<number> {
  const { plugin, result, cleanup } = await loadAndCompile(args.options, args.positionals);
  try {
    const dryRun = Boolean(args.options["dry-run"]);
    const global = Boolean(args.options.global);
    const base = global ? os.homedir() : path.resolve(String(args.options.dest ?? "."));

    console.log(
      `\nSoubi install${dryRun ? " (dry-run)" : ""} · ${plugin.config.id} → ${global ? "~ (global)" : path.relative(process.cwd(), base) || "."}`,
    );

    const targets = result.outputs
      .filter((o) => !o.excluded)
      .map((o) => ({
        harness: o.harness,
        displayName: o.displayName,
        dir: path.join(base, installDirFor(o.harness)),
        files: o.files,
      }));

    for (const out of result.outputs) {
      if (out.excluded) console.log(`  ${out.displayName}: skipped (excluded from build)`);
    }

    if (dryRun) {
      for (const t of targets) {
        console.log(`  ${t.displayName} → ${t.dir}`);
        for (const f of t.files) console.log(`      + ${f.path}`);
      }
      console.log("");
      return 0;
    }

    const summaries = await installPlugin(base, plugin.config.id, targets);
    for (const s of summaries) {
      console.log(
        `  ${s.displayName} → ${s.dir} (${s.written} written, ${s.merged} merged, ${s.removed} pruned)`,
      );
    }
    console.log("");
    return 0;
  } finally {
    await cleanup();
  }
}

async function cmdUninstall(args: Args): Promise<number> {
  const global = Boolean(args.options.global);
  const base = global ? os.homedir() : path.resolve(String(args.options.dest ?? "."));
  let id = typeof args.options.id === "string" ? args.options.id : undefined;
  if (!id) {
    const source = String(args.options.cwd ?? args.positionals[0] ?? ".");
    const resolved = await resolveSource(source);
    try {
      const plugin = await scanPlugin(resolved.dir);
      id = plugin.config.id;
    } finally {
      await resolved.cleanup();
    }
  }
  console.log(`\nSoubi uninstall · ${id} ← ${global ? "~ (global)" : path.relative(process.cwd(), base) || "."}`);
  const summaries = await uninstallPlugin(base, id);
  if (summaries.length === 0) {
    const installed = await listInstalled(base);
    console.log(
      `  Nothing to remove for "${id}".` +
        (installed.length ? ` Installed: ${installed.join(", ")}` : ""),
    );
    console.log("");
    return 0;
  }
  for (const s of summaries) {
    console.log(`  ${s.harness} ← ${s.dir} (${s.removed} removed)`);
  }
  console.log("");
  return 0;
}

/* -------------------------------------------------------------------------- */
/*  tools                                                                     */
/* -------------------------------------------------------------------------- */

async function cmdTools(args: Args): Promise<number> {
  const source = String(args.options.cwd ?? args.positionals[0] ?? ".");
  const resolved = await resolveSource(source);
  try {
    const specs = await loadToolSpecs(resolved.dir);
    const call = typeof args.options.call === "string" ? args.options.call : undefined;

    if (!call) {
      console.log(`\nTools in ${path.relative(process.cwd(), resolved.dir) || "."}:`);
      if (specs.length === 0) console.log("  (none)");
      for (const t of specs) {
        console.log(`  • ${t.name}${t.description ? ` — ${t.description}` : ""}`);
      }
      console.log("");
      return 0;
    }

    const tool = specs.find((t) => t.name === call);
    if (!tool) fail(`no tool named "${call}". Available: ${specs.map((t) => t.name).join(", ") || "(none)"}`);
    if (typeof tool!.execute !== "function") fail(`tool "${call}" has no execute() function.`);
    let toolArgs: Record<string, unknown> = {};
    if (typeof args.options.args === "string") {
      try {
        toolArgs = JSON.parse(args.options.args);
      } catch {
        fail(`--args must be valid JSON.`);
      }
    }
    const out = await tool!.execute!(toolArgs, {});
    console.log(typeof out === "string" ? out : JSON.stringify(out, null, 2));
    return 0;
  } finally {
    await resolved.cleanup();
  }
}

/* -------------------------------------------------------------------------- */
/*  port                                                                      */
/* -------------------------------------------------------------------------- */

async function cmdPort(args: Args): Promise<number> {
  const src = args.positionals[0];
  if (!src) fail("port requires a source plugin directory: soubi port <dir> [--out <dir>]");
  const srcDir = path.resolve(String(src));
  const outDir = path.resolve(String(args.options.out ?? `${srcDir}-soubi`));
  console.log(`\nSoubi port · ${srcDir} → ${path.relative(process.cwd(), outDir) || "."}`);
  const { wrote, notes } = await portClaudePlugin(srcDir, outDir);
  for (const w of wrote) console.log(`  + ${w}`);
  for (const n of notes) console.log(`  note: ${n}`);
  console.log(`\n  Ported ${wrote.length} file(s). Review, then \`soubi check --cwd ${path.relative(process.cwd(), outDir) || "."}\`.\n`);
  return 0;
}

/* -------------------------------------------------------------------------- */
/*  add-harness                                                               */
/* -------------------------------------------------------------------------- */

async function cmdAddHarness(args: Args): Promise<number> {
  const id = args.positionals[0];
  if (!id) fail("add-harness requires an id: soubi add-harness <id> [--name \"Display Name\"]");
  const displayName =
    typeof args.options.name === "string"
      ? args.options.name
      : id!.charAt(0).toUpperCase() + id!.slice(1);
  const monorepoRoot = findMonorepoRoot(process.cwd());
  const result = await scaffoldHarness(monorepoRoot, String(id), displayName);
  console.log(`\nSoubi add-harness · ${id} (${displayName})`);
  for (const w of result.wrote) console.log(`  + ${w}`);
  console.log("\n  Next steps:");
  for (const s of result.nextSteps) console.log(`    - ${s}`);
  console.log("");
  return 0;
}

function findMonorepoRoot(from: string): string {
  let dir = from;
  for (let i = 0; i < 8; i++) {
    if (
      existsSync(path.join(dir, "pnpm-workspace.yaml")) ||
      existsSync(path.join(dir, "turbo.json"))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return from;
}

/* -------------------------------------------------------------------------- */
/*  dev (watch)                                                               */
/* -------------------------------------------------------------------------- */

async function cmdDev(args: Args): Promise<number> {
  const cwd = path.resolve(String(args.options.cwd ?? args.positionals[0] ?? "."));
  const outRoot = resolveOut(cwd, args.options);
  const doInstall = Boolean(args.options.install);
  const adapters = await loadAdapters(cwd);

  const run = async () => {
    try {
      const plugin = await scanPlugin(cwd, { fresh: true });
      const only = resolveHarnesses(args.options, adapters);
      const result = compile(plugin, adapters, only ? { only } : {});
      for (const out of result.outputs) {
        if (out.excluded) continue;
        const dest = path.join(outRoot, out.harness);
        await rimraf(dest);
        await writeFiles(dest, out.files);
        if (doInstall) {
          await installPlugin(cwd, plugin.config.id, [
            {
              harness: out.harness,
              displayName: out.displayName,
              dir: path.join(cwd, installDirFor(out.harness)),
              files: out.files,
            },
          ]);
        }
      }
      const built = result.outputs.filter((o) => !o.excluded).length;
      const time = new Date().toLocaleTimeString();
      console.log(
        `[${time}] rebuilt ${built} target(s), ${result.warnings.length} warning(s), ${result.failures.length} failure(s)`,
      );
    } catch (err) {
      console.error(`[dev] build error: ${(err as Error).message}`);
    }
  };

  console.log(`Soubi dev · watching ${path.relative(process.cwd(), cwd) || "."} → ${path.relative(process.cwd(), outRoot)}/`);
  await run();

  let timer: NodeJS.Timeout | null = null;
  const debounced = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 150);
  };

  const { watch } = await import("node:fs");
  watch(cwd, { recursive: true }, (_event, filename) => {
    if (filename && (filename.includes(".soubi-out") || filename.startsWith("."))) {
      return;
    }
    debounced();
  });

  console.log("Watching for changes… (Ctrl-C to stop)");
  await new Promise(() => {});
  return 0;
}

/* -------------------------------------------------------------------------- */

function help(): void {
  console.log(`
Soubi — compile one plugin definition to many agent harnesses.

Usage:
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
}

function fail(message: string): never {
  console.error(`soubi: ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  let code = 0;
  switch (args.command) {
    case "build":
      code = await cmdBuild(args);
      break;
    case "check":
      code = await cmdCheck(args);
      break;
    case "install":
      code = await cmdInstall(args);
      break;
    case "uninstall":
      code = await cmdUninstall(args);
      break;
    case "tools":
      code = await cmdTools(args);
      break;
    case "port":
      code = await cmdPort(args);
      break;
    case "add-harness":
      code = await cmdAddHarness(args);
      break;
    case "dev":
      code = await cmdDev(args);
      break;
    case "help":
    case "--help":
    case "-h":
      help();
      break;
    default:
      console.error(`soubi: unknown command "${args.command}"`);
      help();
      code = 1;
  }
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
