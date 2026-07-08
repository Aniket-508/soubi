/**
 * The Soubi file-system router.
 *
 * Analogous to Next.js's app-router: it walks a plugin folder and, purely by
 * convention, turns the tree into a fully-resolved `PortablePlugin`. Nothing
 * needs manual wiring — dropping `skills/diff-review/SKILL.md` on disk is enough
 * to register a skill, just like `app/about/page.tsx` registers a route.
 *
 * Conventions
 *   plugin.config.ts            → PluginConfig (default export or `config`)
 *   AGENTS.md | CLAUDE.md | ... → top-level instructions
 *   skills/<name>/SKILL.md      → a skill; sibling files become assets
 *   skills/<name>.ts            → a skill via defineSkill()
 *   commands/<name>.{ts,js,md}  → a command
 *   agents/<name>.{ts,js,md}    → a subagent
 *   hooks/<name>.{ts,js}        → a hook
 *   tools.ts                    → defineTool[] (array or default export)
 *   assets/**                   → plugin-wide passthrough assets
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { parseFrontmatter } from "./frontmatter.js";
import {
  isFileRef,
  type AgentSpec,
  type AssetFile,
  type CommandDefinition,
  type CommandSpec,
  type FileRef,
  type HookDefinition,
  type HookSpec,
  type InstructionsDoc,
  type InstructionsInput,
  type McpServerConfig,
  type McpServerDefinition,
  type PluginConfig,
  type PortablePlugin,
  type SkillDefinition,
  type SkillSpec,
  type SubagentDefinition,
  type ToolDefinition,
  type ToolSpec,
  type ToolsModule,
} from "./types.js";

const MODULE_EXTS = [".ts", ".tsx", ".mts", ".js", ".mjs"];
const INSTRUCTION_FILE_CANDIDATES = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "instructions.md",
];

export interface ScanOptions {
  /** Bust the module cache (used by dev/watch to pick up edits). */
  fresh?: boolean;
}

export async function scanPlugin(
  rootDir: string,
  options: ScanOptions = {},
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
      normalizeCommand,
    ),
    loadAgents(abs, options),
    loadModuleDir<HookSpec, HookDefinition>(
      abs,
      "hooks",
      options,
      normalizeHook,
    ),
    loadTools(abs, options),
    loadPluginAssets(abs, config),
    loadMcpServers(abs, config, options),
  ]);
  const { tools, module: toolsModule } = toolsResult;

  // Pull component-level hooks declared inside agents up into the flat hook
  // list too, tagged with their scopeAgent, so adapters can choose to emit them
  // either inline (Claude subagent frontmatter) or as scoped top-level hooks.
  const agentScopedHooks: HookDefinition[] = [];
  for (const agent of agents) {
    for (const h of agent.hooks ?? []) {
      agentScopedHooks.push({ ...h, scopeAgent: agent.name });
    }
  }

  return {
    config,
    instructions,
    skills,
    commands,
    agents,
    hooks: [...hooks, ...agentScopedHooks],
    tools,
    mcpServers,
    toolsModule,
    assets,
    rootDir: abs,
  };
}

/* -------------------------------------------------------------------------- */
/*  Module loading                                                            */
/* -------------------------------------------------------------------------- */

async function importModule(
  file: string,
  options: ScanOptions,
): Promise<Record<string, unknown>> {
  const url = pathToFileURL(file).href + (options.fresh ? `?t=${Date.now()}` : "");
  return (await import(url)) as Record<string, unknown>;
}

async function loadConfig(
  rootDir: string,
  options: ScanOptions,
): Promise<PluginConfig> {
  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `plugin.config${ext}`),
  );
  if (!file) {
    // Fall back to the folder name as the id so toy plugins still build.
    return { id: path.basename(rootDir) };
  }
  const mod = await importModule(file, options);
  const value = (mod.default ?? mod.config) as PluginConfig | undefined;
  if (!value || typeof value !== "object") {
    throw new Error(
      `plugin.config must default-export (or export \`config\`) a PluginConfig object: ${file}`,
    );
  }
  if (!value.id) {
    throw new Error(`plugin.config is missing required \`id\`: ${file}`);
  }
  return value;
}

async function loadInstructions(
  rootDir: string,
): Promise<InstructionsDoc | undefined> {
  for (const candidate of INSTRUCTION_FILE_CANDIDATES) {
    const file = path.join(rootDir, candidate);
    if (await exists(file)) {
      const raw = await fs.readFile(file, "utf8");
      const { frontmatter, body } = parseFrontmatter(raw);
      return {
        kind: "instructions",
        id: path.basename(candidate, ".md"),
        text: body.trim(),
        frontmatter,
        sourcePath: file,
      };
    }
  }
  return undefined;
}

/* -------------------------------------------------------------------------- */
/*  Skills                                                                    */
/* -------------------------------------------------------------------------- */

async function loadSkills(
  rootDir: string,
  options: ScanOptions,
): Promise<SkillDefinition[]> {
  const dir = path.join(rootDir, "skills");
  if (!(await exists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const skills: SkillDefinition[] = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const skillDir = path.join(dir, entry.name);
      const skillMd = path.join(skillDir, "SKILL.md");
      if (await exists(skillMd)) {
        skills.push(await loadSkillFromMarkdown(entry.name, skillMd, skillDir));
      }
    } else if (entry.isFile() && isModuleFile(entry.name)) {
      const spec = await loadDefaultSpec<SkillSpec>(
        path.join(dir, entry.name),
        options,
        "skill",
      );
      if (spec) {
        const name = spec.name ?? baseName(entry.name);
        skills.push(
          await normalizeSkill(spec, name, path.join(dir, entry.name)),
        );
      }
    }
  }
  return skills;
}

async function loadSkillFromMarkdown(
  name: string,
  skillMd: string,
  skillDir: string,
): Promise<SkillDefinition> {
  const raw = await fs.readFile(skillMd, "utf8");
  const { frontmatter, body } = parseFrontmatter(raw);
  const assets = await collectAssets(skillDir, [path.basename(skillMd)]);
  const { description, allowedTools, onUnsupported, rest } =
    splitKnownFrontmatter(frontmatter);
  return {
    kind: "skill",
    name: typeof frontmatter.name === "string" ? frontmatter.name : name,
    description,
    allowedTools,
    instructions: body.trim(),
    frontmatter: rest,
    assets,
    onUnsupported,
    sourcePath: skillMd,
  };
}

async function normalizeSkill(
  spec: SkillSpec,
  name: string,
  sourcePath: string,
): Promise<SkillDefinition> {
  const dir = path.dirname(sourcePath);
  return {
    kind: "skill",
    name,
    description: spec.description,
    allowedTools: spec.allowedTools,
    instructions: await resolveInstructions(spec.instructions, dir),
    frontmatter: spec.frontmatter ?? {},
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    onUnsupported: spec.onUnsupported,
    sourcePath,
  };
}

/* -------------------------------------------------------------------------- */
/*  Agents (modules or markdown)                                              */
/* -------------------------------------------------------------------------- */

async function loadAgents(
  rootDir: string,
  options: ScanOptions,
): Promise<SubagentDefinition[]> {
  const dir = path.join(rootDir, "agents");
  if (!(await exists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const agents: SubagentDefinition[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.endsWith(".md")) {
      agents.push(await loadAgentFromMarkdown(entry.name, full));
    } else if (isModuleFile(entry.name)) {
      const spec = await loadDefaultSpec<AgentSpec>(full, options, "agent");
      if (spec) {
        agents.push(
          await normalizeAgent(spec, spec.name ?? baseName(entry.name), full),
        );
      }
    }
  }
  return agents;
}

async function loadAgentFromMarkdown(
  fileName: string,
  full: string,
): Promise<SubagentDefinition> {
  const raw = await fs.readFile(full, "utf8");
  const { frontmatter, body } = parseFrontmatter(raw);
  const { description, allowedTools, onUnsupported, rest } =
    splitKnownFrontmatter(frontmatter);
  return {
    kind: "agent",
    name: typeof frontmatter.name === "string" ? frontmatter.name : baseName(fileName),
    description,
    model: typeof frontmatter.model === "string" ? frontmatter.model : undefined,
    allowedTools,
    filePatterns: toStringArray(frontmatter.filePatterns ?? frontmatter["file-patterns"]),
    hooks: [],
    instructions: body.trim(),
    frontmatter: rest,
    assets: [],
    onUnsupported,
    sourcePath: full,
  };
}

async function normalizeAgent(
  spec: AgentSpec,
  name: string,
  sourcePath: string,
): Promise<SubagentDefinition> {
  const dir = path.dirname(sourcePath);
  return {
    kind: "agent",
    name,
    description: spec.description,
    model: spec.model,
    allowedTools: spec.allowedTools,
    filePatterns: spec.filePatterns,
    hooks: (spec.hooks ?? []).map((h) => normalizeHookSpec(h, sourcePath)),
    instructions: await resolveInstructions(spec.instructions, dir),
    frontmatter: spec.frontmatter ?? {},
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    onUnsupported: spec.onUnsupported,
    harness: spec.harness,
    sourcePath,
  };
}

/* -------------------------------------------------------------------------- */
/*  Generic module-dir loader (commands, hooks)                               */
/* -------------------------------------------------------------------------- */

async function loadModuleDir<S, D>(
  rootDir: string,
  dirName: string,
  options: ScanOptions,
  normalize: (spec: S, fileName: string, full: string) => Promise<D> | D,
): Promise<D[]> {
  const dir = path.join(rootDir, dirName);
  if (!(await exists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const out: D[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !isModuleFile(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const mod = await importModule(full, options);
    const spec = (mod.default ?? mod.spec) as S | undefined;
    if (spec) out.push(await normalize(spec, entry.name, full));
  }
  return out;
}

async function normalizeCommand(
  spec: CommandSpec,
  fileName: string,
  full: string,
): Promise<CommandDefinition> {
  const dir = path.dirname(full);
  return {
    kind: "command",
    name: spec.name ?? baseName(fileName),
    description: spec.description,
    argumentHint: spec.argumentHint,
    allowedTools: spec.allowedTools,
    instructions: await resolveInstructions(spec.instructions, dir),
    frontmatter: spec.frontmatter ?? {},
    assets: await resolveAssetPaths(spec.assets ?? [], dir),
    onUnsupported: spec.onUnsupported,
    harness: spec.harness as CommandDefinition["harness"],
    sourcePath: full,
  };
}

function normalizeHook(
  spec: HookSpec,
  fileName: string,
  full: string,
): HookDefinition {
  return {
    kind: "hook",
    id: spec.id ?? baseName(fileName),
    event: spec.event,
    handler: spec.handler,
    matcher: spec.matcher,
    description: spec.description,
    onUnsupported: spec.onUnsupported,
    scopeAgent: spec.scopeAgent,
    harness: spec.harness,
    sourcePath: full,
  };
}

function normalizeHookSpec(spec: HookSpec, sourcePath: string): HookDefinition {
  return {
    kind: "hook",
    id: spec.id ?? `${spec.event}`,
    event: spec.event,
    handler: spec.handler,
    matcher: spec.matcher,
    description: spec.description,
    onUnsupported: spec.onUnsupported,
    scopeAgent: spec.scopeAgent,
    harness: spec.harness,
    sourcePath,
  };
}

interface ToolsResult {
  tools: ToolDefinition[];
  module?: ToolsModule;
}

async function loadTools(
  rootDir: string,
  options: ScanOptions,
): Promise<ToolsResult> {
  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `tools${ext}`),
  );
  if (!file) return { tools: [] };
  const mod = await importModule(file, options);
  const raw = (mod.default ?? mod.tools) as ToolSpec | ToolSpec[] | undefined;
  if (!raw) return { tools: [] };
  const specs = Array.isArray(raw) ? raw : [raw];
  const tools: ToolDefinition[] = specs.map((spec) => ({
    kind: "tool",
    name: spec.name,
    description: spec.description,
    inputSchema: spec.inputSchema,
    onUnsupported: spec.onUnsupported,
    sourcePath: file,
  }));
  // Capture the module verbatim so adapters can copy it and generate glue
  // (an MCP stdio server) that imports the real `execute` functions.
  const module: ToolsModule = {
    relativePath: path.basename(file),
    sourcePath: file,
    contents: await fs.readFile(file, "utf8"),
  };
  return { tools, module };
}

/* -------------------------------------------------------------------------- */
/*  MCP servers                                                               */
/* -------------------------------------------------------------------------- */

async function loadMcpServers(
  rootDir: string,
  config: PluginConfig,
  options: ScanOptions,
): Promise<McpServerDefinition[]> {
  const merged: Record<string, McpServerConfig> = { ...(config.mcpServers ?? {}) };

  // Optional `mcp.ts` convention: default export a Record<name, config> or an
  // array of { name, config }.
  const file = await firstExisting(
    rootDir,
    MODULE_EXTS.map((ext) => `mcp${ext}`),
  );
  if (file) {
    const mod = await importModule(file, options);
    const raw = (mod.default ?? mod.mcpServers) as unknown;
    if (Array.isArray(raw)) {
      for (const entry of raw as { name: string; config: McpServerConfig }[]) {
        if (entry?.name && entry.config) merged[entry.name] = entry.config;
      }
    } else if (raw && typeof raw === "object") {
      Object.assign(merged, raw as Record<string, McpServerConfig>);
    }
  }

  return Object.entries(merged).map(([name, serverConfig]) => ({
    kind: "mcp",
    name,
    config: serverConfig,
  }));
}

/* -------------------------------------------------------------------------- */
/*  Assets                                                                    */
/* -------------------------------------------------------------------------- */

async function loadPluginAssets(
  rootDir: string,
  config: PluginConfig,
): Promise<AssetFile[]> {
  const out: AssetFile[] = [];
  const assetDir = path.join(rootDir, "assets");
  if (await exists(assetDir)) {
    out.push(...(await collectAssets(assetDir, [], "assets")));
  }
  for (const rel of config.assets ?? []) {
    const full = path.join(rootDir, rel);
    if (await exists(full)) {
      out.push({
        sourcePath: full,
        relativePath: rel,
        contents: await fs.readFile(full),
        executable: await isExecutable(full),
      });
    }
  }
  // Author-provided extra files (readText / readDir helpers).
  for (const f of config.files ?? []) {
    out.push({
      sourcePath: f.path,
      relativePath: f.path,
      contents: Buffer.isBuffer(f.contents)
        ? f.contents
        : Buffer.from(f.contents, "utf8"),
      executable: f.executable,
    });
  }
  return out;
}

async function isExecutable(p: string): Promise<boolean> {
  try {
    const st = await fs.stat(p);
    return (st.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

/** Collect every file in a dir (recursively) except `exclude` basenames. */
async function collectAssets(
  dir: string,
  exclude: string[],
  prefix = "",
): Promise<AssetFile[]> {
  const out: AssetFile[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      out.push(
        ...(await collectAssets(
          path.join(dir, entry.name),
          exclude,
          path.posix.join(prefix, entry.name),
        )),
      );
    } else if (entry.isFile() && !exclude.includes(entry.name)) {
      const full = path.join(dir, entry.name);
      out.push({
        sourcePath: full,
        relativePath: path.posix.join(prefix, entry.name),
        contents: await fs.readFile(full),
        executable: await isExecutable(full),
      });
    }
  }
  return out;
}

async function resolveAssetPaths(
  paths: string[],
  baseDir: string,
): Promise<AssetFile[]> {
  const out: AssetFile[] = [];
  for (const rel of paths) {
    const full = path.resolve(baseDir, rel);
    if (await exists(full)) {
      out.push({
        sourcePath: full,
        relativePath: path.basename(rel),
        contents: await fs.readFile(full),
        executable: await isExecutable(full),
      });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*  Shared helpers                                                            */
/* -------------------------------------------------------------------------- */

async function loadDefaultSpec<S>(
  full: string,
  options: ScanOptions,
  expectedKind: string,
): Promise<S | undefined> {
  const mod = await importModule(full, options);
  const spec = (mod.default ?? mod.spec) as (S & { kind?: string }) | undefined;
  if (spec && spec.kind && spec.kind !== expectedKind) {
    throw new Error(
      `Expected a ${expectedKind} definition in ${full}, got kind="${spec.kind}".`,
    );
  }
  return spec;
}

async function resolveInstructions(
  input: InstructionsInput,
  baseDir: string,
): Promise<string> {
  if (isFileRef(input)) {
    const full = path.resolve(baseDir, (input as FileRef).path);
    const raw = await fs.readFile(full, "utf8");
    const { body } = parseFrontmatter(raw);
    return body.trim();
  }
  return String(input);
}

interface KnownFrontmatter {
  description?: string;
  allowedTools?: string[];
  onUnsupported?: "drop" | "degrade" | "fail";
  rest: Record<string, unknown>;
}

function splitKnownFrontmatter(
  fm: Record<string, unknown>,
): KnownFrontmatter {
  const rest = { ...fm };
  delete rest.name;
  delete rest.description;
  delete rest["allowed-tools"];
  delete rest.allowedTools;
  delete rest.onUnsupported;
  const onUnsupported = fm.onUnsupported;
  return {
    description:
      typeof fm.description === "string" ? fm.description : undefined,
    allowedTools: toStringArray(fm.allowedTools ?? fm["allowed-tools"]),
    onUnsupported:
      onUnsupported === "drop" ||
      onUnsupported === "degrade" ||
      onUnsupported === "fail"
        ? onUnsupported
        : undefined,
    rest,
  };
}

function toStringArray(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (typeof value === "string") {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

function isModuleFile(name: string): boolean {
  if (name.endsWith(".d.ts")) return false;
  return MODULE_EXTS.some((ext) => name.endsWith(ext));
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

async function firstExisting(
  dir: string,
  candidates: string[],
): Promise<string | undefined> {
  for (const c of candidates) {
    const full = path.join(dir, c);
    if (await exists(full)) return full;
  }
  return undefined;
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
