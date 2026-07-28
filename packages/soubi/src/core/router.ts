import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { parseFrontmatter } from "./frontmatter.js";
import { isFileRef } from "./types.js";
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
  ToolsModule,
} from "./types.js";

const MODULE_EXTS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const INSTRUCTION_FILE_CANDIDATES = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "instructions.md",
];

export interface ScanOptions {
  fresh?: boolean;
}

const importModule = async function importModule(
  file: string,
  options: ScanOptions
): Promise<Record<string, unknown>> {
  const url =
    pathToFileURL(file).href + (options.fresh ? `?t=${Date.now()}` : "");
  return (await import(url)) as Record<string, unknown>;
};

const baseName = function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/u, "");
};

const isModuleFile = function isModuleFile(name: string): boolean {
  if (name.endsWith(".d.ts")) {
    return false;
  }
  return MODULE_EXTS.some((ext) => name.endsWith(ext));
};

const exists = async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};

const firstExisting = async function firstExisting(
  dir: string,
  candidates: string[]
): Promise<string | undefined> {
  const fulls = candidates.map((c) => path.join(dir, c));
  const results = await Promise.all(fulls.map(exists));
  const idx = results.findIndex(Boolean);
  return idx === -1 ? undefined : fulls[idx];
};

const isExecutable = async function isExecutable(p: string): Promise<boolean> {
  try {
    await fs.access(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

const toStringArray = function toStringArray(
  value: unknown
): string[] | undefined {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
};

interface KnownFrontmatter {
  description?: string;
  allowedTools?: string[];
  onUnsupported?: "drop" | "degrade" | "fail";
  rest: Record<string, unknown>;
}

const splitKnownFrontmatter = function splitKnownFrontmatter(
  fm: Record<string, unknown>
): KnownFrontmatter {
  const {
    _name,
    description,
    "allowed-tools": at1,
    allowedTools: at2,
    onUnsupported,
    ...rest
  } = fm;
  return {
    allowedTools: toStringArray(at2 ?? at1),
    description: typeof description === "string" ? description : undefined,
    onUnsupported:
      onUnsupported === "drop" ||
      onUnsupported === "degrade" ||
      onUnsupported === "fail"
        ? onUnsupported
        : undefined,
    rest,
  };
};

const collectAssets = async function collectAssets(
  dir: string,
  exclude: string[],
  prefix = ""
): Promise<AssetFile[]> {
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

const resolveAssetPaths = async function resolveAssetPaths(
  paths: string[],
  baseDir: string
): Promise<AssetFile[]> {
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

const resolveInstructions = async function resolveInstructions(
  input: InstructionsInput,
  baseDir: string
): Promise<string> {
  if (isFileRef(input)) {
    const full = path.resolve(baseDir, (input as FileRef).path);
    const raw = await fs.readFile(full, "utf-8");
    const { body } = parseFrontmatter(raw);
    return body.trim();
  }
  return String(input);
};

const loadDefaultSpec = async function loadDefaultSpec<S>(
  full: string,
  options: ScanOptions,
  expectedKind: string
): Promise<S | undefined> {
  const mod = await importModule(full, options);
  const spec = (mod.default ?? mod.spec) as (S & { kind?: string }) | undefined;
  if (spec?.kind && spec.kind !== expectedKind) {
    throw new Error(
      `Expected a ${expectedKind} definition in ${full}, got kind="${spec.kind}".`
    );
  }
  return spec;
};

const normalizeHook = function normalizeHook(
  spec: HookSpec,
  fileName: string,
  full: string
): HookDefinition {
  return {
    description: spec.description,
    event: spec.event,
    handler: spec.handler,
    harness: spec.harness,
    id: spec.id ?? baseName(fileName),
    kind: "hook",
    matcher: spec.matcher,
    onUnsupported: spec.onUnsupported,
    scopeAgent: spec.scopeAgent,
    sourcePath: full,
  };
};

const normalizeHookSpec = function normalizeHookSpec(
  spec: HookSpec,
  sourcePath: string
): HookDefinition {
  return {
    description: spec.description,
    event: spec.event,
    handler: spec.handler,
    harness: spec.harness,
    id: spec.id ?? `${spec.event}`,
    kind: "hook",
    matcher: spec.matcher,
    onUnsupported: spec.onUnsupported,
    scopeAgent: spec.scopeAgent,
    sourcePath,
  };
};

const normalizeCommand = async function normalizeCommand(
  spec: CommandSpec,
  fileName: string,
  full: string
): Promise<CommandDefinition> {
  const dir = path.dirname(full);
  return {
    allowedTools: spec.allowedTools,
    argumentHint: spec.argumentHint,
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    description: spec.description,
    frontmatter: spec.frontmatter ?? {},
    harness: spec.harness,
    instructions: await resolveInstructions(spec.instructions, dir),
    kind: "command",
    name: spec.name ?? baseName(fileName),
    onUnsupported: spec.onUnsupported,
    sourcePath: full,
  };
};

const normalizeSkill = async function normalizeSkill(
  spec: SkillSpec,
  name: string,
  sourcePath: string
): Promise<SkillDefinition> {
  const dir = path.dirname(sourcePath);
  return {
    allowedTools: spec.allowedTools,
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    description: spec.description,
    frontmatter: spec.frontmatter ?? {},
    instructions: await resolveInstructions(spec.instructions, dir),
    kind: "skill",
    name,
    onUnsupported: spec.onUnsupported,
    sourcePath,
  };
};

const normalizeAgent = async function normalizeAgent(
  spec: AgentSpec,
  name: string,
  sourcePath: string
): Promise<SubagentDefinition> {
  const dir = path.dirname(sourcePath);
  return {
    allowedTools: spec.allowedTools,
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    description: spec.description,
    filePatterns: spec.filePatterns,
    frontmatter: spec.frontmatter ?? {},
    harness: spec.harness,
    hooks: (spec.hooks ?? []).map((h) => normalizeHookSpec(h, sourcePath)),
    instructions: await resolveInstructions(spec.instructions, dir),
    kind: "agent",
    model: spec.model,
    name,
    onUnsupported: spec.onUnsupported,
    sourcePath,
  };
};

const loadSkillFromMarkdown = async function loadSkillFromMarkdown(
  name: string,
  skillMd: string,
  skillDir: string
): Promise<SkillDefinition> {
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
    sourcePath: skillMd,
  };
};

const loadAgentFromMarkdown = async function loadAgentFromMarkdown(
  fileName: string,
  full: string
): Promise<SubagentDefinition> {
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
        : baseName(fileName),
    onUnsupported,
    sourcePath: full,
  };
};

const loadConfig = async function loadConfig(
  rootDir: string,
  options: ScanOptions
): Promise<PluginConfig> {
  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `plugin.config${ext}`)
  );
  if (!file) {
    return { id: path.basename(rootDir) };
  }
  const mod = await importModule(file, options);
  const value = (mod.default ?? mod.config) as PluginConfig | undefined;
  if (!value || typeof value !== "object") {
    throw new Error(
      `plugin.config must default-export (or export \`config\`) a PluginConfig object: ${file}`
    );
  }
  if (!value.id) {
    throw new Error(`plugin.config is missing required \`id\`: ${file}`);
  }
  return value;
};

const loadInstructions = async function loadInstructions(
  rootDir: string
): Promise<InstructionsDoc | undefined> {
  const files = INSTRUCTION_FILE_CANDIDATES.map((candidate) => ({
    candidate,
    file: path.join(rootDir, candidate),
  }));
  const results = await Promise.all(
    files.map(async ({ candidate, file }) => {
      if (await exists(file)) {
        const raw = await fs.readFile(file, "utf-8");
        const { frontmatter, body } = parseFrontmatter(raw);
        return {
          frontmatter,
          id: path.basename(candidate, ".md"),
          kind: "instructions" as const,
          sourcePath: file,
          text: body.trim(),
        };
      }
    })
  );
  return results.find(Boolean);
};

const loadSkills = async function loadSkills(
  rootDir: string,
  options: ScanOptions
): Promise<SkillDefinition[]> {
  const dir = path.join(rootDir, "skills");
  if (!(await exists(dir))) {
    return [];
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries.map(async (entry) => {
      if (entry.isDirectory()) {
        const skillDir = path.join(dir, entry.name);
        const skillMd = path.join(skillDir, "SKILL.md");
        if (await exists(skillMd)) {
          return loadSkillFromMarkdown(entry.name, skillMd, skillDir);
        }
        return;
      }
      if (entry.isFile() && isModuleFile(entry.name)) {
        const spec = await loadDefaultSpec<SkillSpec>(
          path.join(dir, entry.name),
          options,
          "skill"
        );
        if (spec) {
          const name = spec.name ?? baseName(entry.name);
          return normalizeSkill(spec, name, path.join(dir, entry.name));
        }
      }
    })
  );
  return results.filter(Boolean) as SkillDefinition[];
};

const loadAgents = async function loadAgents(
  rootDir: string,
  options: ScanOptions
): Promise<SubagentDefinition[]> {
  const dir = path.join(rootDir, "agents");
  if (!(await exists(dir))) {
    return [];
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries.map(async (entry) => {
      if (!entry.isFile()) {
        return;
      }
      const full = path.join(dir, entry.name);
      if (entry.name.endsWith(".md")) {
        return loadAgentFromMarkdown(entry.name, full);
      }
      if (isModuleFile(entry.name)) {
        const spec = await loadDefaultSpec<AgentSpec>(full, options, "agent");
        if (spec) {
          return normalizeAgent(spec, spec.name ?? baseName(entry.name), full);
        }
      }
    })
  );
  return results.filter(Boolean) as SubagentDefinition[];
};

const loadModuleDir = async function loadModuleDir<S, D>(
  rootDir: string,
  dirName: string,
  options: ScanOptions,
  normalize: (spec: S, fileName: string, full: string) => Promise<D> | D
): Promise<D[]> {
  const dir = path.join(rootDir, dirName);
  if (!(await exists(dir))) {
    return [];
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && isModuleFile(entry.name))
      .map(async (entry) => {
        const full = path.join(dir, entry.name);
        const mod = await importModule(full, options);
        const spec = (mod.default ?? mod.spec) as S | undefined;
        if (spec) {
          return normalize(spec, entry.name, full);
        }
      })
  );
  return results.filter(Boolean) as D[];
};

interface ToolsResult {
  tools: ToolDefinition[];
  module?: ToolsModule;
}

const loadTools = async function loadTools(
  rootDir: string,
  options: ScanOptions
): Promise<ToolsResult> {
  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `tools${ext}`)
  );
  if (!file) {
    return { tools: [] };
  }
  const mod = await importModule(file, options);
  const raw = (mod.default ?? mod.tools) as ToolSpec | ToolSpec[] | undefined;
  if (!raw) {
    return { tools: [] };
  }
  const specs = Array.isArray(raw) ? raw : [raw];
  const tools: ToolDefinition[] = specs.map((spec) => ({
    description: spec.description,
    inputSchema: spec.inputSchema,
    kind: "tool",
    name: spec.name,
    onUnsupported: spec.onUnsupported,
    sourcePath: file,
  }));
  const moduleObj: ToolsModule = {
    contents: await fs.readFile(file, "utf-8"),
    relativePath: path.basename(file),
    sourcePath: file,
  };
  return { module: moduleObj, tools };
};

const loadMcpServers = async function loadMcpServers(
  rootDir: string,
  config: PluginConfig,
  options: ScanOptions
): Promise<McpServerDefinition[]> {
  const merged: Record<string, McpServerConfig> = {
    ...config.mcpServers,
  };

  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `mcp${ext}`)
  );
  if (file) {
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

const loadPluginAssets = async function loadPluginAssets(
  rootDir: string,
  config: PluginConfig
): Promise<AssetFile[]> {
  const out: AssetFile[] = [];
  const assetDir = path.join(rootDir, "assets");
  if (await exists(assetDir)) {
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

export const scanPlugin = async function scanPlugin(
  rootDir: string,
  options: ScanOptions = {}
): Promise<PortablePlugin> {
  const abs = path.resolve(rootDir);
  const config = await loadConfig(abs, options);

  const [
    instructions,
    skills,
    commands,
    agents,
    hooks,
    toolsResult,
    assets,
    mcpServers,
  ] = await Promise.all([
    loadInstructions(abs),
    loadSkills(abs, options),
    loadModuleDir<CommandSpec, CommandDefinition>(
      abs,
      "commands",
      options,
      normalizeCommand
    ),
    loadAgents(abs, options),
    loadModuleDir<HookSpec, HookDefinition>(
      abs,
      "hooks",
      options,
      normalizeHook
    ),
    loadTools(abs, options),
    loadPluginAssets(abs, config),
    loadMcpServers(abs, config, options),
  ]);
  const { tools, module: toolsModule } = toolsResult;

  const agentScopedHooks: HookDefinition[] = [];
  for (const agent of agents) {
    for (const h of agent.hooks ?? []) {
      agentScopedHooks.push({ ...h, scopeAgent: agent.name });
    }
  }

  return {
    agents,
    assets,
    commands,
    config,
    hooks: [...hooks, ...agentScopedHooks],
    instructions,
    mcpServers,
    rootDir: abs,
    skills,
    tools,
    toolsModule,
  };
};
