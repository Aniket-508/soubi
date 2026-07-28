import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

export interface ResolvedSource {
  dir: string;
  cleanup: () => Promise<void>;
}

const NOOP = (): Promise<void> => Promise.resolve();

const tempDir = (prefix: string): Promise<string> =>
  fs.mkdtemp(path.join(os.tmpdir(), prefix));

const exists = async (p: string): Promise<boolean> => {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};

const run = async (
  cmd: string,
  args: string[],
  cwd?: string
): Promise<string> => {
  const execFileAsync = promisify(execFile);
  try {
    const { stdout } = await execFileAsync(cmd, args, { cwd });
    return stdout;
  } catch (error) {
    const err = error as { code?: number; stderr?: string };
    throw new Error(
      `\`${cmd} ${args.join(" ")}\` exited ${err.code}\n${err.stderr}`,
      { cause: error }
    );
  }
};

const fetchGithub = async (spec: string): Promise<ResolvedSource> => {
  const [repo, ref] = spec.split("#");
  const dir = await tempDir("soubi-gh-");
  const url = `https://github.com/${repo}.git`;
  const args = ["clone", "--depth", "1"];
  if (ref) {
    args.push("--branch", ref);
  }
  args.push(url, dir);
  await run("git", args);
  return {
    cleanup: () => fs.rm(dir, { force: true, recursive: true }),
    dir,
  };
};

const fetchNpm = async (spec: string): Promise<ResolvedSource> => {
  const dir = await tempDir("soubi-npm-");
  const output = await run("npm", ["pack", spec, "--silent"], dir);
  const tgz = output.trim().split("\n").pop() ?? "";
  await run("tar", ["-xzf", tgz, "-C", dir]);
  const pkgDir = path.join(dir, "package");
  const scanDir = (await exists(pkgDir)) ? pkgDir : dir;
  return {
    cleanup: () => fs.rm(dir, { force: true, recursive: true }),
    dir: scanDir,
  };
};

export const resolveSource = async (
  source: string
): Promise<ResolvedSource> => {
  if (source.startsWith("github:")) {
    return fetchGithub(source.slice("github:".length));
  }
  if (source.startsWith("npm:")) {
    return fetchNpm(source.slice("npm:".length));
  }
  if (
    /^[\w.-]+\/[\w.-]+$/u.test(source) &&
    !source.startsWith(".") &&
    !(await exists(path.resolve(source)))
  ) {
    return fetchGithub(source);
  }
  const dir = path.resolve(source);
  return { cleanup: NOOP, dir };
};
