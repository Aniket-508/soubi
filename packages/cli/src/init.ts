import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;

export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export interface InitOptions {
  allowExisting?: boolean;
  force?: boolean;
  git?: boolean;
  install?: boolean;
  packageManager?: PackageManager;
  targetDir: string;
}

export interface InitResult {
  files: string[];
  gitInitialized: boolean;
  installed: boolean;
  packageManager: PackageManager;
  skipped: string[];
  targetDir: string;
}

const exists = async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};

const normalizeId = function normalizeId(targetDir: string): string {
  const normalized = path
    .basename(targetDir)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "");
  return normalized || "my-plugin";
};

export const detectPackageManager =
  function detectPackageManager(): PackageManager {
    const userAgent = process.env.npm_config_user_agent ?? "";
    const found = PACKAGE_MANAGERS.find((manager) =>
      userAgent.startsWith(`${manager}/`)
    );
    return found ?? "npm";
  };

const run = function run(command: string, args: string[], cwd: string): void {
  const result = spawnSync(command, args, {
    cwd,
    shell: process.platform === "win32",
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} exited with ${result.status}`
    );
  }
};

const hasGitBoundary = async function hasGitBoundary(
  from: string
): Promise<boolean> {
  if (await exists(path.join(from, ".git"))) {
    return true;
  }
  const parent = path.dirname(from);
  return parent === from ? false : hasGitBoundary(parent);
};

const ensureSafeTarget = function ensureSafeTarget(targetDir: string): void {
  const { root } = path.parse(targetDir);
  if (targetDir === root || targetDir === os.homedir()) {
    throw new Error(`refusing to initialize Soubi in "${targetDir}"`);
  }
};

const readJson = async function readJson(
  filePath: string
): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf-8")) as Record<
      string,
      unknown
    >;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") {
      return {};
    }
    throw new Error(`cannot read ${filePath}: ${(error as Error).message}`, {
      cause: error,
    });
  }
};

const asRecord = function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
};

const packageJson = function packageJson(
  id: string,
  existing: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...existing,
    description:
      existing.description ?? "A portable agent plugin built with Soubi.",
    devDependencies: {
      "@types/node": "^22.10.2",
      soubi: "latest",
      typescript: "^5.7.2",
      ...asRecord(existing.devDependencies),
    },
    name: existing.name ?? id,
    private: existing.private ?? true,
    scripts: {
      build: "soubi build .",
      check: "soubi check .",
      dev: "soubi dev .",
      "soubi:build": "soubi build .",
      "soubi:check": "soubi check .",
      "soubi:dev": "soubi dev .",
      ...asRecord(existing.scripts),
    },
    type: existing.type ?? "module",
    version: existing.version ?? "0.1.0",
  };
};

const templateFiles = function templateFiles(
  id: string
): Record<string, string> {
  return {
    ".gitignore": ["node_modules", ".soubi-out", ""].join("\n"),
    "AGENTS.md": [
      "# Plugin instructions",
      "",
      "You are a careful coding assistant. Make focused changes, preserve the",
      "project's conventions, and verify your work before reporting completion.",
      "",
      "## Working agreement",
      "",
      "- Read the relevant files before editing.",
      "- Prefer small, reversible changes.",
      "- Report actionable findings with evidence.",
      "",
    ].join("\n"),
    "README.md": [
      `# ${id}`,
      "",
      "A portable agent plugin built with [Soubi](https://github.com/tarkaworks/soubi).",
      "",
      "```bash",
      "npm run check",
      "npm run build",
      "npm run dev",
      "```",
      "",
      "Compiled harness artifacts are written to `.soubi-out/`.",
      "",
    ].join("\n"),
    "plugin.config.ts": [
      'import { defineConfig } from "soubi";',
      "",
      "export default defineConfig({",
      `  id: "${id}",`,
      '  description: "A portable agent plugin.",',
      '  version: "0.1.0",',
      "});",
      "",
    ].join("\n"),
    "skills/review/SKILL.md": [
      "---",
      "name: review",
      "description: Review a change for correctness and maintainability",
      "---",
      "",
      "Inspect the relevant changes and surrounding code.",
      "",
      "1. Identify concrete defects or regressions.",
      "2. Run the smallest useful verification.",
      "3. Report findings by severity with file references.",
      "",
    ].join("\n"),
    "tsconfig.json": `${JSON.stringify(
      {
        compilerOptions: {
          module: "NodeNext",
          moduleResolution: "NodeNext",
          noEmit: true,
          strict: true,
          target: "ES2022",
        },
        include: ["**/*.ts"],
      },
      null,
      2
    )}\n`,
  };
};

const writeTemplate = async function writeTemplate(
  targetDir: string,
  relativePath: string,
  contents: string,
  force: boolean
): Promise<"skipped" | "written"> {
  const destination = path.join(targetDir, relativePath);
  if (!force && (await exists(destination))) {
    return "skipped";
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, contents);
  return "written";
};

const installDependencies = function installDependencies(
  packageManager: PackageManager,
  targetDir: string
): void {
  run(packageManager, ["install"], targetDir);
};

export const initPlugin = async function initPlugin(
  options: InitOptions
): Promise<InitResult> {
  const targetDir = path.resolve(options.targetDir);
  const packageManager = options.packageManager ?? detectPackageManager();
  const force = options.force ?? false;
  ensureSafeTarget(targetDir);

  const targetExists = await exists(targetDir);
  const entries = targetExists ? await fs.readdir(targetDir) : [];
  if (entries.length > 0 && !options.allowExisting && !force) {
    throw new Error(
      `target directory is not empty: ${targetDir}. Use "soubi init ." inside an existing project or pass --force.`
    );
  }

  await fs.mkdir(targetDir, { recursive: true });
  const id = normalizeId(targetDir);
  const files: string[] = [];
  const skipped: string[] = [];
  const existingPackage = await readJson(path.join(targetDir, "package.json"));
  await fs.writeFile(
    path.join(targetDir, "package.json"),
    `${JSON.stringify(packageJson(id, existingPackage), null, 2)}\n`
  );
  files.push("package.json");

  const templateResults = await Promise.all(
    Object.entries(templateFiles(id)).map(async ([relativePath, contents]) => ({
      relativePath,
      result: await writeTemplate(targetDir, relativePath, contents, force),
    }))
  );
  for (const { relativePath, result } of templateResults) {
    (result === "written" ? files : skipped).push(relativePath);
  }

  let gitInitialized = false;
  if ((options.git ?? true) && !(await hasGitBoundary(targetDir))) {
    run("git", ["init"], targetDir);
    gitInitialized = true;
  }

  let installed = false;
  if (options.install ?? true) {
    installDependencies(packageManager, targetDir);
    installed = true;
  }

  return {
    files,
    gitInitialized,
    installed,
    packageManager,
    skipped,
    targetDir,
  };
};
