/**
 * Resolve a plugin "source" to a local directory Soubi can scan.
 *
 * Supported forms:
 *   .                       a local path (default)
 *   ./path | /abs/path      a local path
 *   owner/repo             → GitHub (shorthand)
 *   github:owner/repo[#ref] → GitHub
 *   npm:pkg[@version]       → npm package
 *
 * Remote sources are fetched into a temp dir using the system `git` / `npm`
 * (no bundled network stack). Returns the directory to scan plus a cleanup fn.
 */

import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export interface ResolvedSource {
  dir: string;
  origin: string;
  cleanup: () => Promise<void>;
}

const NOOP = async (): Promise<void> => {};

export async function resolveSource(source: string): Promise<ResolvedSource> {
  if (source.startsWith("github:")) {
    return fetchGithub(source.slice("github:".length));
  }
  if (source.startsWith("npm:")) {
    return fetchNpm(source.slice("npm:".length));
  }
  // owner/repo shorthand — but only when it isn't an existing local path
  // (relative paths like "examples/diff-river" also match this shape).
  if (
    /^[\w.-]+\/[\w.-]+$/.test(source) &&
    !source.startsWith(".") &&
    !(await exists(path.resolve(source)))
  ) {
    return fetchGithub(source);
  }
  const dir = path.resolve(source);
  return { dir, origin: dir, cleanup: NOOP };
}

async function tempDir(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function fetchGithub(spec: string): Promise<ResolvedSource> {
  const [repo, ref] = spec.split("#");
  const dir = await tempDir("soubi-gh-");
  const url = `https://github.com/${repo}.git`;
  const args = ["clone", "--depth", "1"];
  if (ref) args.push("--branch", ref);
  args.push(url, dir);
  await run("git", args);
  return {
    dir,
    origin: `github:${spec}`,
    cleanup: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

async function fetchNpm(spec: string): Promise<ResolvedSource> {
  const dir = await tempDir("soubi-npm-");
  // `npm pack` downloads a tarball; extract it with the system tar.
  const tgz = (await run("npm", ["pack", spec, "--silent"], dir)).trim().split("\n").pop()!;
  await run("tar", ["-xzf", tgz, "-C", dir]);
  const pkgDir = path.join(dir, "package");
  const scanDir = (await exists(pkgDir)) ? pkgDir : dir;
  return {
    dir: scanDir,
    origin: `npm:${spec}`,
    cleanup: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function run(cmd: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += String(d)));
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.on("error", (err) =>
      reject(new Error(`failed to run \`${cmd}\`: ${err.message}`)),
    );
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`\`${cmd} ${args.join(" ")}\` exited ${code}\n${stderr}`));
    });
  });
}
