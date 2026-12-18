import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { build } from "esbuild";

import { parseFrontmatter } from "../core/frontmatter.js";
import { isFileRef } from "../core/types.js";
import type {
  AgentSpec,
  AssetFile,
  CommandDefinition,
  CommandSpec,
  FileRef,
  HookDefinition,
  HookSpec,
  InstructionsDoc,
  InstructionsInput,
  McpServerConfig,
  McpServerDefinition,
  PluginConfig,
  PortablePlugin,
  SkillDefinition,
  SkillSpec,
  SubagentDefinition,
  ToolDefinition,
  ToolSpec,
  ToolBundle,
} from "../core/types.js";
import { discoverPlugin } from "./discover-plugin.js";
import { ProjectDiscoveryError } from "./manifest.js";
import type { SourceReference } from "./manifest.js";
import {
  normalizeAgent,
  normalizeCommand,
  normalizeHook,
  normalizeSkill,
  sourceName,
  splitKnownFrontmatter,
  toStringArray,
} from "./normalize.js";
import { diskProjectSource } from "./project-source.js";
import { validatePortablePlugin } from "./validate-plugin.js";

export interface ScanOptions {
  fresh?: boolean;
}

const importModule = async (
  file: string,
  options: ScanOptions
): Promise<Record<string, unknown>> => {
  const url =
    pathToFileURL(file).href + (options.fresh ? `?t=${Date.now()}` : "");
  return (await import(url)) as Record<string, unknown>;
};

const exists = async (p: string): Promise<boolean> => {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};

const isExecutable = async (p: string): Promise<boolean> => {
  try {
    await fs.access(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

const collectAssets = async (
  dir: string,
  exclude: string[],
  prefix = ""
): Promise<AssetFile[]> => {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries.map(async (entry) => {
      if (entry.isDirectory()) {
        return collectAssets(
          path.join(dir, entry.name),
          exclude,
          path.posix.join(prefix, entry.name)
        );
      }
      if (entry.isFile() && !exclude.includes(entry.name)) {
        const full = path.join(dir, entry.name);
        const [contents, executable] = await Promise.all([
          fs.readFile(full),
          isExecutable(full),
        ]);
        return [
          {
            contents,
            executable,
            relativePath: path.posix.join(prefix, entry.name),
            sourcePath: full,
          },
        ];
      }
      return [];
    })
  );
  return results.flat();
};

const resolveAssetPaths = async (
  paths: string[],
  baseDir: string
): Promise<AssetFile[]> => {
  const results = await Promise.all(
    paths.map(async (rel) => {
      const full = path.resolve(baseDir, rel);
      if (!(await exists(full))) {
        return [];
      }
      const [contents, executable] = await Promise.all([
        fs.readFile(full),
        isExecutable(full),
      ]);
      return [
        {
          contents,
          executable,
          relativePath: path.basename(rel),
          sourcePath: full,
        },
      ];
    })
  );
  return results.flat();
};

const resolveInstructions = async (
  input: InstructionsInput,
  baseDir: string
): Promise<string> => {
  if (isFileRef(input)) {
    const full = path.resolve(baseDir, (input as FileRef).path);
    const raw = await fs.readFile(full, "utf-8");
    const { body } = parseFrontmatter(raw);
    return body.trim();
  }
  return String(input);
};

const loadDefaultSpec = async <S>(
  full: string,
  options: ScanOptions,
  expectedKind: string
): Promise<S | undefined> => {
  const mod = await importModule(full, options);
  const spec = (mod.default ?? mod.spec) as
    | (S & { kind?: unknown })
    | undefined;
  if (!spec || typeof spec !== "object") {
    throw new Error(
      `Expected a default-exported ${expectedKind} definition in ${full}.`
    );
  }
  if (spec.kind !== expectedKind) {
    throw new Error(
      `Expected a ${expectedKind} definition in ${full}, got kind=${JSON.stringify(spec.kind)}.`
    );
  }
  return spec;
};

const loadFailure = (
  sourcePath: string,
  error: unknown
): ProjectDiscoveryError => {
  if (error instanceof ProjectDiscoveryError) {
    return error;
  }
  return new ProjectDiscoveryError([
    {
      code: "source/load-failed",
      message: `cannot load ${sourcePath}: ${(error as Error).message}`,
      severity: "error",
      sourcePath,
    },
  ]);
};

const loadReferences = async <T>(
  sources: SourceReference[],
  load: (source: SourceReference) => Promise<T | undefined>
): Promise<T[]> => {
  const settled = await Promise.allSettled(sources.map(load));
  const diagnostics = settled.flatMap((result, index) => {
    if (result.status === "fulfilled") {
      return [];
    }
    return loadFailure(
      sources[index]?.absolutePath ?? "<unknown source>",
      result.reason
    ).diagnostics;
  });
  if (diagnostics.length > 0) {
    throw new ProjectDiscoveryError(diagnostics);
  }
  return settled.flatMap((result): T[] =>
    result.status === "fulfilled" && result.value !== undefined
      ? [result.value]
      : []
  );
};

const loadCommandDefinition = async (
  spec: CommandSpec,
  fileName: string,
  full: string
): Promise<CommandDefinition> => {
  const dir = path.dirname(full);
  const [instructions, assets] = await Promise.all([
    resolveInstructions(spec.instructions, dir),
    resolveAssetPaths(spec.assets ?? [], dir),
  ]);
  return normalizeCommand(spec, fileName, full, instructions, assets);
};

const loadSkillDefinition = async (
  spec: SkillSpec,
  name: string,
  sourcePath: string
): Promise<SkillDefinition> => {
  const dir = path.dirname(sourcePath);
  const [instructions, assets] = await Promise.all([
    resolveInstructions(spec.instructions, dir),
    resolveAssetPaths(spec.assets ?? [], dir),
  ]);
  return normalizeSkill(spec, name, sourcePath, instructions, assets);
};

const loadAgentDefinition = async (
  spec: AgentSpec,
  name: string,
  sourcePath: string
): Promise<SubagentDefinition> => {
  const dir = path.dirname(sourcePath);
  const [instructions, assets] = await Promise.all([
    resolveInstructions(spec.instructions, dir),
    resolveAssetPaths(spec.assets ?? [], dir),
  ]);
  return normalizeAgent(spec, name, sourcePath, instructions, assets);
};

const loadSkillFromMarkdown = async (
  name: string,
  skillMd: string,
  skillDir: string
): Promise<SkillDefinition> => {
  const raw = await fs.readFile(skillMd, "utf-8");
  const { frontmatter, body } = parseFrontmatter(raw);
  const assets = await collectAssets(skillDir, [path.basename(skillMd)]);
  const { description, allowedTools, onUnsupported, rest } =
    splitKnownFrontmatter(frontmatter);
  return {
    allowedTools,
    assets,
    description,
    frontmatter: rest,
    instructions: body.trim(),
    kind: "skill",
    name: typeof frontmatter.name === "string" ? frontmatter.name : name,
    onUnsupported,
    rawSource: raw,
    sourcePath: skillMd,
  };
};

const loadAgentFromMarkdown = async (
  fileName: string,
  full: string
): Promise<SubagentDefinition> => {
  const raw = await fs.readFile(full, "utf-8");
  const { frontmatter, body } = parseFrontmatter(raw);
  const { description, allowedTools, onUnsupported, rest } =
    splitKnownFrontmatter(frontmatter);
  return {
    allowedTools,
    assets: [],
    description,
    filePatterns: toStringArray(
      frontmatter.filePatterns ?? frontmatter["file-patterns"]
    ),
    frontmatter: rest,
    hooks: [],
    instructions: body.trim(),
    kind: "agent",
    model:
      typeof frontmatter.model === "string" ? frontmatter.model : undefined,
    name:
      typeof frontmatter.name === "string"
        ? frontmatter.name
        : sourceName(fileName),
    onUnsupported,
    sourcePath: full,
  };
};

const loadConfig = async (
  rootDir: string,
  source: SourceReference | undefined,
  options: ScanOptions
): Promise<PluginConfig> => {
  if (!source) {
    return { id: path.basename(rootDir) };
  }
  const file = source.absolutePath;
  const mod = await importModule(file, options);
  const value = (mod.default ?? mod.config) as PluginConfig | undefined;
  if (!value || typeof value !== "object") {
    throw new Error(
      `plugin.config must default-export (or export \`config\`) a PluginConfig object: ${file}`
    );
  }
  if (typeof value.id !== "string" || value.id.length === 0) {
    throw new Error(`plugin.config is missing required \`id\`: ${file}`);
  }
  return value;
};

const loadInstructions = async (
  source: SourceReference | undefined
): Promise<InstructionsDoc | undefined> => {
  if (!source) {
    return undefined;
  }
  const raw = await fs.readFile(source.absolutePath, "utf-8");
  const { frontmatter, body } = parseFrontmatter(raw);
  return {
    frontmatter,
    id: path.basename(source.relativePath, ".md"),
    kind: "instructions",
    sourcePath: source.absolutePath,
    text: body.trim(),
  };
};

const loadSkills = (
  sources: SourceReference[],
  options: ScanOptions
): Promise<SkillDefinition[]> =>
  loadReferences(sources, async (source) => {
    if (source.format === "markdown") {
      const skillDir = path.dirname(source.absolutePath);
      return loadSkillFromMarkdown(
        path.basename(skillDir),
        source.absolutePath,
        skillDir
      );
    }
    const spec = await loadDefaultSpec<SkillSpec>(
      source.absolutePath,
      options,
      "skill"
    );
    if (spec) {
      const name = spec.name ?? sourceName(path.basename(source.relativePath));
      return loadSkillDefinition(spec, name, source.absolutePath);
    }
  });

const loadAgents = (
  sources: SourceReference[],
  options: ScanOptions
): Promise<SubagentDefinition[]> =>
  loadReferences(sources, async (source) => {
    const fileName = path.basename(source.relativePath);
    if (source.format === "markdown") {
      return loadAgentFromMarkdown(fileName, source.absolutePath);
    }
    const spec = await loadDefaultSpec<AgentSpec>(
      source.absolutePath,
      options,
      "agent"
    );
    if (spec) {
      return loadAgentDefinition(
        spec,
        spec.name ?? sourceName(fileName),
        source.absolutePath
      );
    }
  });

const loadModuleDir = <S, D>(
  sources: SourceReference[],
  options: ScanOptions,
  expectedKind: string,
  normalize: (spec: S, fileName: string, full: string) => Promise<D> | D
): Promise<D[]> =>
  loadReferences(sources, async (source) => {
    const spec = await loadDefaultSpec<S>(
      source.absolutePath,
      options,
      expectedKind
    );
    if (spec) {
      return normalize(
        spec,
        path.basename(source.relativePath),
        source.absolutePath
      );
    }
  });

interface ToolsResult {
  tools: ToolDefinition[];
  bundle?: ToolBundle;
}

const loadTools = async (
  source: SourceReference | undefined,
  options: ScanOptions
): Promise<ToolsResult> => {
  if (!source) {
    return { tools: [] };
  }
  const file = source.absolutePath;
  const mod = await importModule(file, options);
  const raw = (mod.default ?? mod.tools) as ToolSpec | ToolSpec[] | undefined;
  if (!raw) {
    return { tools: [] };
  }
  const specs = Array.isArray(raw) ? raw : [raw];
  for (const spec of specs) {
    if (
      !spec ||
      typeof spec !== "object" ||
      spec.kind !== "tool" ||
      typeof spec.name !== "string" ||
      spec.name.length === 0
    ) {
      throw new Error(
        `Expected every tool in ${file} to have kind="tool" and a non-empty name.`
      );
    }
  }
  const tools: ToolDefinition[] = specs.map((spec) => ({
    description: spec.description,
    inputSchema: spec.inputSchema,
    kind: "tool",
    name: spec.name,
    onUnsupported: spec.onUnsupported,
    sourcePath: file,
  }));
  const bundleResult = await build({
    bundle: true,
    entryPoints: [file],
    format: "esm",
    legalComments: "none",
    outfile: "tools.mjs",
    platform: "node",
    sourcemap: "inline",
    target: "node20",
    treeShaking: true,
    write: false,
  });
  const [output] = bundleResult.outputFiles;
  if (!output) {
    throw new Error(`tool bundler produced no output for ${file}`);
  }
  const bundle: ToolBundle = {
    contents: output.text,
    sourcePath: file,
  };
  return { bundle, tools };
};

const loadMcpServers = async (
  source: SourceReference | undefined,
  config: PluginConfig,
  options: ScanOptions
): Promise<McpServerDefinition[]> => {
  const merged: Record<string, McpServerConfig> = {
    ...config.mcpServers,
  };

  if (source) {
    const file = source.absolutePath;
    const mod = await importModule(file, options);
    const raw = (mod.default ?? mod.mcpServers) as unknown;
    if (Array.isArray(raw)) {
      for (const entry of raw as { name: string; config: McpServerConfig }[]) {
        if (entry?.name && entry.config) {
          merged[entry.name] = entry.config;
        }
      }
    } else if (raw && typeof raw === "object") {
      Object.assign(merged, raw as Record<string, McpServerConfig>);
    }
  }

  return Object.entries(merged).map(([name, serverConfig]) => ({
    config: serverConfig,
    kind: "mcp",
    name,
  }));
};

const loadPluginAssets = async (
  rootDir: string,
  config: PluginConfig,
  assetSource: SourceReference | undefined
): Promise<AssetFile[]> => {
  const out: AssetFile[] = [];
  if (assetSource) {
    const assetDir = assetSource.absolutePath;
    out.push(...(await collectAssets(assetDir, [], "assets")));
  }
  const assetResults = await Promise.all(
    (config.assets ?? []).map(async (rel) => {
      const full = path.join(rootDir, rel);
      if (!(await exists(full))) {
        return [];
      }
      const [contents, executable] = await Promise.all([
        fs.readFile(full),
        isExecutable(full),
      ]);
      return [
        {
          contents,
          executable,
          relativePath: rel,
          sourcePath: full,
        },
      ];
    })
  );
  out.push(...assetResults.flat());
  for (const f of config.files ?? []) {
    out.push({
      contents: Buffer.isBuffer(f.contents)
        ? f.contents
        : Buffer.from(f.contents, "utf-8"),
      executable: f.executable,
      relativePath: f.path,
      sourcePath: f.path,
    });
  }
  return out;
};

export const scanPlugin = async (
  rootDir: string,
  options: ScanOptions = {}
): Promise<PortablePlugin> => {
  const abs = path.resolve(rootDir);
  const discovery = await discoverPlugin(diskProjectSource, abs);
  const errors = discovery.diagnostics.filter(
    ({ severity }) => severity === "error"
  );
  if (!discovery.manifest || errors.length > 0) {
    throw new ProjectDiscoveryError(discovery.diagnostics);
  }
  const { manifest } = discovery;
  let config: PluginConfig;
  try {
    config = await loadConfig(abs, manifest.config, options);
  } catch (error) {
    throw loadFailure(manifest.config?.absolutePath ?? abs, error);
  }

  const loads = [
    loadInstructions(manifest.instructions),
    loadSkills(manifest.skills, options),
    loadModuleDir<CommandSpec, CommandDefinition>(
      manifest.commands,
      options,
      "command",
      loadCommandDefinition
    ),
    loadAgents(manifest.agents, options),
    loadModuleDir<HookSpec, HookDefinition>(
      manifest.hooks,
      options,
      "hook",
      normalizeHook
    ),
    loadTools(manifest.tools, options),
    loadPluginAssets(abs, config, manifest.assets),
    loadMcpServers(manifest.mcp, config, options),
  ] as const;
  const settled = await Promise.allSettled(loads);
  const sourcePaths = [
    manifest.instructions?.absolutePath ?? abs,
    path.join(abs, "skills"),
    path.join(abs, "commands"),
    path.join(abs, "agents"),
    path.join(abs, "hooks"),
    manifest.tools?.absolutePath ?? abs,
    manifest.assets?.absolutePath ?? abs,
    manifest.mcp?.absolutePath ?? abs,
  ];
  const loadDiagnostics = settled.flatMap((result, index) =>
    result.status === "rejected"
      ? loadFailure(sourcePaths[index] ?? abs, result.reason).diagnostics
      : []
  );
  if (loadDiagnostics.length > 0) {
    throw new ProjectDiscoveryError(loadDiagnostics);
  }
  const values = settled.map((result) => {
    if (result.status !== "fulfilled") {
      throw new Error("unreachable rejected plugin load");
    }
    return result.value;
  });
  const instructions = values[0] as InstructionsDoc | undefined;
  const skills = values[1] as SkillDefinition[];
  const commands = values[2] as CommandDefinition[];
  const agents = values[3] as SubagentDefinition[];
  const hooks = values[4] as HookDefinition[];
  const toolsResult = values[5] as ToolsResult;
  const assets = values[6] as AssetFile[];
  const mcpServers = values[7] as McpServerDefinition[];
  const { bundle: toolBundle, tools } = toolsResult;

  const agentScopedHooks: HookDefinition[] = [];
  for (const agent of agents) {
    for (const h of agent.hooks ?? []) {
      agentScopedHooks.push({ ...h, scopeAgent: agent.name });
    }
  }

  const plugin: PortablePlugin = {
    agents,
    assets,
    commands,
    config,
    hooks: [...hooks, ...agentScopedHooks],
    instructions,
    mcpServers,
    rootDir: abs,
    skills,
    toolBundle,
    tools,
  };
  const validationDiagnostics = validatePortablePlugin(plugin);
  if (validationDiagnostics.length > 0) {
    throw new ProjectDiscoveryError(validationDiagnostics);
  }
  return plugin;
};
