#!/usr/bin/env -S npx tsx
/**
 * Soubi CLI.
 *
 *   soubi build    [--cwd <dir>] [--out <dir>] [--harness a,b]
 *   soubi check    [--cwd <dir>] [--harness a,b] [--strict]
 *   soubi install  [--cwd <dir>] [--dest <dir>] [--harness a,b] [--global] [--dry-run]
 *   soubi dev      [--cwd <dir>] [--out <dir>] [--harness a,b] [--install]
 *
 * `build` writes `.soubi-out/<harness>/`. `check` validates and reports every
 * problem across every target at once (ap-sdk-style) without writing. `dev`
 * watches the plugin folder and rebuilds (optionally live-installing) on save.
 */

import os from "node:os";
import path from "node:path";

import { scanPlugin, type HarnessId, type PortablePlugin } from "@soubi/core";
import { compile, type CompileResult } from "@soubi/compiler";

import { ADAPTERS, ADAPTER_BY_ID, INSTALL_DIRS } from "./adapters.js";
import { writeFiles, rimraf } from "./io.js";
import { reportCompile } from "./report.js";

interface Args {
  command: string;
  options: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "help";
  const rest = command === "help" && argv[0] !== "help" ? argv : argv.slice(1);
  const options: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!;
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) {
      options[key] = true;
    } else {
      options[key] = next;
      i++;
    }
  }
  return { command, options };
}

function resolveHarnesses(options: Args["options"]): HarnessId[] | undefined {
  const raw = options.harness;
  if (typeof raw !== "string") return undefined;
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as HarnessId[];
  for (const id of ids) {
    if (!ADAPTER_BY_ID[id]) {
      fail(`unknown harness "${id}". Known: ${ADAPTERS.map((a) => a.id).join(", ")}`);
    }
  }
  return ids;
}

async function loadAndCompile(options: Args["options"]): Promise<{
  cwd: string;
  plugin: PortablePlugin;
  result: CompileResult;
}> {
  const cwd = path.resolve(String(options.cwd ?? "."));
  const plugin = await scanPlugin(cwd, { fresh: Boolean(options.fresh) });
  const only = resolveHarnesses(options);
  const result = compile(plugin, ADAPTERS, only ? { only } : {});
  return { cwd, plugin, result };
}

/** Resolve `--out` relative to the plugin dir (absolute paths pass through). */
function resolveOut(cwd: string, options: Args["options"]): string {
  const out = String(options.out ?? ".soubi-out");
  return path.isAbsolute(out) ? out : path.join(cwd, out);
}

/* -------------------------------------------------------------------------- */
/*  build                                                                     */
/* -------------------------------------------------------------------------- */

async function cmdBuild(options: Args["options"]): Promise<number> {
  const { cwd, result } = await loadAndCompile(options);
  const outRoot = resolveOut(cwd, options);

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
  return result.failures.length > 0 && options.strict ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/*  check                                                                     */
/* -------------------------------------------------------------------------- */

async function cmdCheck(options: Args["options"]): Promise<number> {
  const { result } = await loadAndCompile(options);
  reportCompile(result);
  if (result.failures.length === 0 && result.warnings.length === 0) {
    console.log("  No problems found.\n");
  }
  // check is a report: nonzero only when something is actually broken.
  return result.failures.length > 0 ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/*  install                                                                   */
/* -------------------------------------------------------------------------- */

async function cmdInstall(options: Args["options"]): Promise<number> {
  const { result } = await loadAndCompile(options);
  const dryRun = Boolean(options["dry-run"]);
  const global = Boolean(options.global);
  const base = global
    ? os.homedir()
    : path.resolve(String(options.dest ?? "."));

  console.log(
    `\nSoubi install${dryRun ? " (dry-run)" : ""} → ${global ? "~ (global)" : path.relative(process.cwd(), base) || "."}`,
  );

  for (const out of result.outputs) {
    if (out.excluded) {
      console.log(`  ${out.displayName}: skipped (excluded from build)`);
      continue;
    }
    const dest = path.join(base, INSTALL_DIRS[out.harness]);
    if (dryRun) {
      console.log(`  ${out.displayName} → ${dest}`);
      for (const f of out.files) console.log(`      + ${f.path}`);
    } else {
      const n = await writeFiles(dest, out.files);
      console.log(`  ${out.displayName} → ${dest} (${n} files)`);
    }
  }
  console.log("");
  return 0;
}

/* -------------------------------------------------------------------------- */
/*  dev (watch)                                                               */
/* -------------------------------------------------------------------------- */

async function cmdDev(options: Args["options"]): Promise<number> {
  const cwd = path.resolve(String(options.cwd ?? "."));
  const outRoot = resolveOut(cwd, options);
  const doInstall = Boolean(options.install);

  const run = async () => {
    try {
      const plugin = await scanPlugin(cwd, { fresh: true });
      const only = resolveHarnesses(options);
      const result = compile(plugin, ADAPTERS, only ? { only } : {});
      for (const out of result.outputs) {
        if (out.excluded) continue;
        const dest = path.join(outRoot, out.harness);
        await rimraf(dest);
        await writeFiles(dest, out.files);
        if (doInstall) {
          await writeFiles(path.join(cwd, INSTALL_DIRS[out.harness]), out.files);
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
  soubi build    [--cwd <dir>] [--out <dir>] [--harness a,b] [--strict]
  soubi check    [--cwd <dir>] [--harness a,b]
  soubi install  [--cwd <dir>] [--dest <dir>] [--harness a,b] [--global] [--dry-run]
  soubi dev      [--cwd <dir>] [--out <dir>] [--harness a,b] [--install]

Harnesses: ${ADAPTERS.map((a) => a.id).join(", ")}
`);
}

function fail(message: string): never {
  console.error(`soubi: ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const { command, options } = parseArgs(process.argv.slice(2));
  let code = 0;
  switch (command) {
    case "build":
      code = await cmdBuild(options);
      break;
    case "check":
      code = await cmdCheck(options);
      break;
    case "install":
      code = await cmdInstall(options);
      break;
    case "dev":
      code = await cmdDev(options);
      break;
    case "help":
    case "--help":
    case "-h":
      help();
      break;
    default:
      console.error(`soubi: unknown command "${command}"`);
      help();
      code = 1;
  }
  process.exit(code);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
