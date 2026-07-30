import path from "node:path";

import { SOURCE_MANIFEST_VERSION } from "./manifest.js";
import type {
  DiscoveryDiagnostic,
  DiscoveryResult,
  SourceManifest,
  SourceReference,
} from "./manifest.js";
import type { ProjectSource, ProjectSourceEntry } from "./project-source.js";

export const MODULE_EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const INSTRUCTION_FILE_CANDIDATES = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "instructions.md",
];

const isModuleFile = (name: string): boolean =>
  !name.endsWith(".d.ts") &&
  MODULE_EXTENSIONS.some((extension) => name.endsWith(extension));

const reference = (
  rootDir: string,
  relativePath: string,
  kind: SourceReference["kind"],
  format: SourceReference["format"]
): SourceReference => ({
  absolutePath: path.resolve(rootDir, relativePath),
  format,
  kind,
  relativePath: relativePath.split(path.sep).join("/"),
});

const selectSingleton = (
  rootDir: string,
  entries: ProjectSourceEntry[],
  candidates: string[],
  kind: SourceReference["kind"],
  diagnostics: DiscoveryDiagnostic[]
): SourceReference | undefined => {
  const names = new Set(
    entries
      .filter(({ kind: entryKind }) => entryKind === "file")
      .map(({ name }) => name)
  );
  const matches = candidates.filter((candidate) => names.has(candidate));
  if (matches.length > 1) {
    diagnostics.push({
      code: "source/duplicate-entry",
      message: `multiple ${kind} sources found; keep only one of: ${matches.join(", ")}`,
      severity: "error",
      sourcePath: rootDir,
    });
  }
  const [selected] = matches;
  return selected
    ? reference(
        rootDir,
        selected,
        kind,
        selected.endsWith(".md") ? "markdown" : "module"
      )
    : undefined;
};

const discoverModuleDirectory = async (
  source: ProjectSource,
  rootDir: string,
  directory: string,
  kind: "agent" | "command" | "hook",
  diagnostics: DiscoveryDiagnostic[]
): Promise<SourceReference[]> => {
  const absoluteDirectory = path.join(rootDir, directory);
  if (!(await source.exists(absoluteDirectory))) {
    return [];
  }
  let entries: ProjectSourceEntry[];
  try {
    entries = await source.readDirectory(absoluteDirectory);
  } catch (error) {
    diagnostics.push({
      code: "source/read-failed",
      message: `cannot read ${kind} source directory ${absoluteDirectory}: ${(error as Error).message}`,
      severity: "error",
      sourcePath: absoluteDirectory,
    });
    return [];
  }
  return entries.flatMap((entry): SourceReference[] => {
    if (entry.kind !== "file") {
      return [];
    }
    let format: SourceReference["format"] | undefined;
    if (kind === "agent" && entry.name.endsWith(".md")) {
      format = "markdown";
    } else if (isModuleFile(entry.name)) {
      format = "module";
    }
    return format
      ? [reference(rootDir, path.join(directory, entry.name), kind, format)]
      : [];
  });
};

const discoverSkills = async (
  source: ProjectSource,
  rootDir: string,
  diagnostics: DiscoveryDiagnostic[]
): Promise<SourceReference[]> => {
  const directory = path.join(rootDir, "skills");
  if (!(await source.exists(directory))) {
    return [];
  }
  let entries: ProjectSourceEntry[];
  try {
    entries = await source.readDirectory(directory);
  } catch (error) {
    diagnostics.push({
      code: "source/read-failed",
      message: `cannot read skill source directory ${directory}: ${(error as Error).message}`,
      severity: "error",
      sourcePath: directory,
    });
    return [];
  }
  const discovered = await Promise.all(
    entries.map(async (entry): Promise<SourceReference | undefined> => {
      if (entry.kind === "file" && isModuleFile(entry.name)) {
        return reference(
          rootDir,
          path.join("skills", entry.name),
          "skill",
          "module"
        );
      }
      if (entry.kind === "directory") {
        const relativePath = path.join("skills", entry.name, "SKILL.md");
        if (await source.exists(path.join(rootDir, relativePath))) {
          return reference(rootDir, relativePath, "skill", "markdown");
        }
      }
      return undefined;
    })
  );
  return discovered.filter(
    (entry): entry is SourceReference => entry !== undefined
  );
};

export const discoverPlugin = async (
  source: ProjectSource,
  requestedRoot: string
): Promise<DiscoveryResult> => {
  const rootDir = path.resolve(requestedRoot);
  const diagnostics: DiscoveryDiagnostic[] = [];
  if (!(await source.exists(rootDir))) {
    return {
      diagnostics: [
        {
          code: "source/root-missing",
          message: `plugin source directory does not exist: ${rootDir}`,
          severity: "error",
          sourcePath: rootDir,
        },
      ],
    };
  }

  let rootEntries: ProjectSourceEntry[];
  try {
    rootEntries = await source.readDirectory(rootDir);
  } catch (error) {
    return {
      diagnostics: [
        {
          code: "source/read-failed",
          message: `cannot read plugin source directory ${rootDir}: ${(error as Error).message}`,
          severity: "error",
          sourcePath: rootDir,
        },
      ],
    };
  }

  const moduleCandidates = (base: string): string[] =>
    MODULE_EXTENSIONS.map((extension) => `${base}${extension}`);
  const config = selectSingleton(
    rootDir,
    rootEntries,
    moduleCandidates("plugin.config"),
    "config",
    diagnostics
  );
  const instructions = selectSingleton(
    rootDir,
    rootEntries,
    INSTRUCTION_FILE_CANDIDATES,
    "instructions",
    diagnostics
  );
  const tools = selectSingleton(
    rootDir,
    rootEntries,
    moduleCandidates("tools"),
    "tools",
    diagnostics
  );
  const mcp = selectSingleton(
    rootDir,
    rootEntries,
    moduleCandidates("mcp"),
    "mcp",
    diagnostics
  );

  const [skills, commands, agents, hooks] = await Promise.all([
    discoverSkills(source, rootDir, diagnostics),
    discoverModuleDirectory(
      source,
      rootDir,
      "commands",
      "command",
      diagnostics
    ),
    discoverModuleDirectory(source, rootDir, "agents", "agent", diagnostics),
    discoverModuleDirectory(source, rootDir, "hooks", "hook", diagnostics),
  ]);
  const manifest: SourceManifest = {
    agents,
    commands,
    config,
    hooks,
    instructions,
    kind: "soubi/source-manifest",
    mcp,
    rootDir,
    skills,
    tools,
    version: SOURCE_MANIFEST_VERSION,
    ...((await source.exists(path.join(rootDir, "assets")))
      ? {
          assets: reference(rootDir, "assets", "assets", "directory"),
        }
      : {}),
  };
  diagnostics.sort(
    (left, right) =>
      left.sourcePath.localeCompare(right.sourcePath) ||
      left.code.localeCompare(right.code)
  );
  return { diagnostics, manifest };
};
