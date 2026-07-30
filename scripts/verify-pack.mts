import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

interface CommandResult {
  stderr: string;
  stdout: string;
}

const requiredArchiveFiles = [
  "package/package.json",
  "package/bin/soubi.mjs",
  "package/LICENSE",
  "package/README.md",
  "package/dist/index.js",
  "package/dist/index.d.ts",
  "package/dist/compiler.js",
  "package/dist/compiler.d.ts",
];

const forbiddenArchiveFiles = [
  "package/dist/adapters.js",
  "package/dist/adapters.d.ts",
  "package/dist/core.js",
  "package/dist/core.d.ts",
  "package/dist/runtime.js",
  "package/dist/runtime.d.ts",
];

const execFileAsync = promisify(execFile);

const run = async (
  command: string,
  args: string[],
  cwd: string
): Promise<CommandResult> => {
  try {
    const { stderr, stdout } = await execFileAsync(command, args, {
      cwd,
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
    });
    return { stderr, stdout };
  } catch (error) {
    const details = error as Error & Partial<CommandResult>;
    throw new Error(
      `${command} ${args.join(" ")} failed: ${details.message}\nstdout:\n${details.stdout ?? ""}\nstderr:\n${details.stderr ?? ""}`,
      { cause: error }
    );
  }
};

const runPnpm = (args: string[], cwd: string): Promise<CommandResult> => {
  const npmExecPath = process.env.npm_execpath;
  return run(
    npmExecPath ? process.execPath : "pnpm",
    npmExecPath ? [npmExecPath, ...args] : args,
    cwd
  );
};

const readTarField = (header: Buffer, start: number, end: number): string => {
  const field = header.subarray(start, end);
  const nullIndex = field.indexOf(0);
  return field
    .subarray(0, nullIndex === -1 ? field.length : nullIndex)
    .toString("utf-8");
};

const readTarSize = (header: Buffer): number => {
  const value = readTarField(header, 124, 136).trim();
  if (!value) {
    return 0;
  }
  if (!/^[0-7]+$/u.test(value)) {
    throw new Error(`Invalid tar entry size: ${JSON.stringify(value)}`);
  }
  return Number.parseInt(value, 8);
};

const isZeroBlock = (block: Buffer): boolean =>
  block.every((byte) => byte === 0);

const validateArchivePath = (entry: string): string => {
  if (!entry || entry.includes("\\") || entry.startsWith("/")) {
    throw new Error(`Unsafe archive entry: ${JSON.stringify(entry)}`);
  }
  const normalized = entry.endsWith("/") ? entry.slice(0, -1) : entry;
  const parts = normalized.split("/");
  if (
    !normalized ||
    parts.some((part) => !part || part === "." || part === "..") ||
    (normalized !== "package" && !normalized.startsWith("package/"))
  ) {
    throw new Error(`Unsafe archive entry: ${JSON.stringify(entry)}`);
  }
  return normalized;
};

const listArchive = async (tarball: string): Promise<Set<string>> => {
  const archive = gunzipSync(await readFile(tarball));
  const entries = new Set<string>();
  let offset = 0;

  while (offset < archive.length) {
    if (offset + 512 > archive.length) {
      throw new Error("Truncated tar header in packed archive.");
    }
    const header = archive.subarray(offset, offset + 512);
    if (isZeroBlock(header)) {
      break;
    }
    const name = readTarField(header, 0, 100);
    const prefix = readTarField(header, 345, 500);
    const entry = prefix ? `${prefix}/${name}` : name;
    const normalized = validateArchivePath(entry);
    entries.add(normalized);

    const size = readTarSize(header);
    offset += 512 + Math.ceil(size / 512) * 512;
    if (offset > archive.length) {
      throw new Error(`Truncated tar entry: ${JSON.stringify(entry)}`);
    }
  }

  return entries;
};

const assertArchive = async (tarball: string): Promise<void> => {
  const entries = await listArchive(tarball);
  for (const required of requiredArchiveFiles) {
    if (!entries.has(required)) {
      throw new Error(`Packed archive is missing required file: ${required}`);
    }
  }
  for (const forbidden of forbiddenArchiveFiles) {
    if (entries.has(forbidden)) {
      throw new Error(`Packed archive exposes an internal file: ${forbidden}`);
    }
  }
  for (const entry of entries) {
    if (entry === "package/src" || entry.startsWith("package/src/")) {
      throw new Error(`Packed archive must not include source files: ${entry}`);
    }
    if (entry === "package/test" || entry.startsWith("package/test/")) {
      throw new Error(`Packed archive must not include test files: ${entry}`);
    }
    if (
      /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/u.test(entry)
    ) {
      throw new Error(`Packed archive must not include a lockfile: ${entry}`);
    }
  }
};

const parseTarball = (result: CommandResult, packDir: string): string => {
  const jsonStart = result.stdout.lastIndexOf("\n{");
  const json = result.stdout.slice(jsonStart === -1 ? 0 : jsonStart + 1).trim();
  let packed: unknown;
  try {
    packed = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `pnpm pack did not produce parseable JSON: ${(error as Error).message}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
      { cause: error }
    );
  }
  const tarballs = Array.isArray(packed) ? packed : [packed];
  if (tarballs.length !== 1) {
    throw new Error(
      `pnpm pack did not report exactly one tarball.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }
  const [item] = tarballs;
  if (
    !item ||
    typeof item !== "object" ||
    !("filename" in item) ||
    typeof item.filename !== "string" ||
    !item.filename.endsWith(".tgz")
  ) {
    throw new Error(
      `pnpm pack did not report a tarball filename.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }
  const tarball = path.resolve(packDir, item.filename);
  const relative = path.relative(packDir, tarball);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(
      `pnpm pack reported an unsafe tarball path: ${item.filename}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }
  return tarball;
};

const assertOutput = (
  result: CommandResult,
  description: string,
  expected: RegExp
): void => {
  if (!expected.test(result.stdout)) {
    throw new Error(
      `${description} did not produce the expected output.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
    );
  }
};

const main = async (): Promise<void> => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "soubi-pack-"));
  try {
    const packDir = path.join(temporaryRoot, "packs");
    const consumerDir = path.join(temporaryRoot, "consumer");
    const fixtureDir = path.join(consumerDir, "fixture");
    await mkdir(fixtureDir, { recursive: true });

    console.log("pack: creating package tarball");
    const packed = await runPnpm(
      [
        "--dir",
        "packages/soubi",
        "pack",
        "--pack-destination",
        packDir,
        "--json",
      ],
      process.cwd()
    );
    const tarball = parseTarball(packed, packDir);

    console.log("archive: validating packed files");
    await assertArchive(tarball);

    console.log("consumer: installing tarball");
    await writeFile(
      path.join(consumerDir, "package.json"),
      `${JSON.stringify(
        {
          dependencies: { soubi: `file:${tarball}` },
          name: "soubi-packed-smoke-consumer",
          private: true,
          type: "module",
        },
        null,
        2
      )}\n`
    );
    await runPnpm(
      [
        "install",
        "--prefer-offline",
        "--ignore-scripts",
        "--frozen-lockfile=false",
      ],
      consumerDir
    );

    await writeFile(
      path.join(fixtureDir, "plugin.config.ts"),
      `import { defineConfig } from "soubi";

export default defineConfig({
  id: "packed-smoke",
  harnesses: ["claude"],
});
`
    );
    await writeFile(
      path.join(fixtureDir, "tools.ts"),
      `import { defineTools } from "soubi";

export default defineTools([
  {
    description: "Echo a value",
    execute: async ({ value }) => ({ content: [{ type: "text", text: value }] }),
    inputSchema: {
      properties: { value: { type: "string" } },
      required: ["value"],
      type: "object",
    },
    name: "echo",
  },
]);
`
    );

    console.log("exports: importing public package surfaces");
    const probePath = path.join(consumerDir, "probe.mjs");
    await writeFile(
      probePath,
      `import { defineConfig } from "soubi";
import { compileProject } from "soubi/compiler";

for (const [name, value] of Object.entries({
  defineConfig,
  compileProject,
})) {
  if (!value) throw new Error(\`Missing public export: \${name}\`);
}

const result = await compileProject(${JSON.stringify(fixtureDir)}, {
  only: ["claude"],
});
if (result.pluginId !== "packed-smoke" || result.outputs.length !== 1) {
  throw new Error("compileProject did not compile the TypeScript fixture");
}
const outputPaths = result.outputs[0]?.files.map((file) => file.path) ?? [];
if (
  !outputPaths.includes("mcp/tools.mjs") ||
  !outputPaths.includes("mcp/tools-server.mjs")
) {
  throw new Error("compileProject did not bundle the TypeScript tool runtime");
}
`
    );
    await run(process.execPath, [probePath], consumerDir);

    const installedCli = path.join(
      consumerDir,
      "node_modules",
      "soubi",
      "bin",
      "soubi.mjs"
    );
    console.log("cli: checking installed launcher help");
    const help = await run(
      process.execPath,
      [installedCli, "--help"],
      consumerDir
    );
    assertOutput(help, "Installed soubi --help", /soubi/iu);

    console.log("cli: checking a minimal installed plugin");
    const checked = await run(
      process.execPath,
      [installedCli, "check", "--cwd", fixtureDir, "--harness", "claude"],
      consumerDir
    );
    assertOutput(checked, "Installed soubi check", /1 built/u);
    if (/failure/iu.test(checked.stdout) || /failure/iu.test(checked.stderr)) {
      throw new Error(
        `Installed soubi check reported a failure.\nstdout:\n${checked.stdout}\nstderr:\n${checked.stderr}`
      );
    }

    console.log("verify:pack passed");
  } finally {
    await rm(temporaryRoot, { force: true, recursive: true });
  }
};

await main();
