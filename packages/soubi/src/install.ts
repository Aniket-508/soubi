import { promises as fs } from "node:fs";
import path from "node:path";

import type { HarnessId, OutputFile } from "./core/index.js";
import { normalizeArtifactPath } from "./core/paths.js";
import { resolveSafeDirectory, resolveSafePath } from "./path-safety.js";

const MANIFEST_REL = ".soubi/manifest.json";

const MERGEABLE: Record<string, string> = {
  ".amp/settings.json": "amp.mcpServers",
  ".cursor/mcp.json": "mcpServers",
  ".kiro/settings/mcp.json": "mcpServers",
  ".mcp.json": "mcpServers",
  "mcp.json": "mcpServers",
  "opencode.json": "mcp",
};

interface OwnedJson {
  file: string;
  container: string;
  keys: string[];
}

interface InstalledTarget {
  harness: HarnessId;
  dir: string;
  files: string[];
  json: OwnedJson[];
}

interface Manifest {
  version: 1;
  plugins: Record<string, { targets: InstalledTarget[] }>;
}

const normalize = normalizeArtifactPath;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const invalidState = (file: string, detail: string): Error =>
  new Error(`invalid install state at ${file}: ${detail}`);

async function readJsonObject(
  file: string,
  absent: null
): Promise<Record<string, unknown> | null>;
async function readJsonObject(
  file: string,
  absent: Record<string, unknown>
): Promise<Record<string, unknown>>;
async function readJsonObject(
  file: string,
  absent: Record<string, unknown> | null
): Promise<Record<string, unknown> | null> {
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return absent;
    }
    throw new Error(
      `cannot read JSON at ${file}: ${(error as Error).message}`,
      {
        cause: error,
      }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `cannot parse JSON at ${file}: ${(error as Error).message}`,
      {
        cause: error,
      }
    );
  }
  if (!isRecord(parsed)) {
    throw invalidState(file, "expected a JSON object");
  }
  return parsed;
}

const parseJsonObject = (
  file: string,
  contents: string | Buffer
): Record<string, unknown> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents.toString());
  } catch (error) {
    throw new Error(
      `cannot parse JSON at ${file}: ${(error as Error).message}`,
      {
        cause: error,
      }
    );
  }
  if (!isRecord(parsed)) {
    throw invalidState(file, "expected a JSON object");
  }
  return parsed;
};

const readContainer = (
  file: string,
  object: Record<string, unknown>,
  container: string
): Record<string, unknown> => {
  const value = object[container];
  if (value === undefined) {
    return {};
  }
  if (!isRecord(value)) {
    throw invalidState(file, `expected ${container} to be a JSON object`);
  }
  return value;
};

const validateManifest = (
  file: string,
  value: Record<string, unknown>
): Manifest => {
  if (value.version !== 1) {
    throw invalidState(file, "expected manifest version 1");
  }
  if (!isRecord(value.plugins)) {
    throw invalidState(file, "expected plugins to be a JSON object");
  }

  const plugins: Manifest["plugins"] = {};
  for (const [pluginId, plugin] of Object.entries(value.plugins)) {
    if (!isRecord(plugin) || !Array.isArray(plugin.targets)) {
      throw invalidState(
        file,
        `expected plugins.${pluginId}.targets to be an array`
      );
    }

    const targets: InstalledTarget[] = plugin.targets.map((target, index) => {
      const targetPath = `plugins.${pluginId}.targets.${index}`;
      if (!isRecord(target)) {
        throw invalidState(file, `expected ${targetPath} to be a JSON object`);
      }
      if (
        typeof target.harness !== "string" ||
        typeof target.dir !== "string"
      ) {
        throw invalidState(
          file,
          `expected ${targetPath} harness and dir to be strings`
        );
      }
      if (!isStringArray(target.files)) {
        throw invalidState(
          file,
          `expected ${targetPath}.files to be an array of strings`
        );
      }
      if (!Array.isArray(target.json)) {
        throw invalidState(file, `expected ${targetPath}.json to be an array`);
      }

      const json: OwnedJson[] = target.json.map((ownership, ownershipIndex) => {
        const ownershipPath = `${targetPath}.json.${ownershipIndex}`;
        if (
          !isRecord(ownership) ||
          typeof ownership.file !== "string" ||
          typeof ownership.container !== "string" ||
          !isStringArray(ownership.keys)
        ) {
          throw invalidState(
            file,
            `expected ${ownershipPath} file/container strings and keys string array`
          );
        }
        return {
          container: ownership.container,
          file: normalizeArtifactPath(ownership.file),
          keys: ownership.keys,
        };
      });

      return {
        dir: target.dir,
        files: target.files.map(normalizeArtifactPath),
        harness: target.harness as HarnessId,
        json,
      };
    });
    plugins[pluginId] = { targets };
  }

  return { plugins, version: 1 };
};

const readManifest = async (base: string): Promise<Manifest> => {
  const file = await resolveSafePath(base, MANIFEST_REL);
  const parsed = await readJsonObject(file, null);
  if (parsed === null) {
    return { plugins: {}, version: 1 };
  }
  return validateManifest(file, parsed);
};

const writeManifest = async (
  base: string,
  manifest: Manifest
): Promise<void> => {
  const file = await resolveSafePath(base, MANIFEST_REL);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
};

const writePlain = async (
  dir: string,
  rel: string,
  file: OutputFile
): Promise<void> => {
  const full = await resolveSafePath(dir, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, file.contents);
  if (file.executable) {
    await fs.chmod(full, 0o755).catch(() => {
      void 0;
    });
  }
};

const mergeJson = async (
  dir: string,
  rel: string,
  container: string,
  contents: string | Buffer
): Promise<string[]> => {
  const full = await resolveSafePath(dir, rel);
  const ours = parseJsonObject(full, contents);
  const ourContainer = readContainer(full, ours, container);
  const ownedKeys = Object.keys(ourContainer);

  const target = await readJsonObject(full, {});
  for (const [k, v] of Object.entries(ours)) {
    if (k === container) {
      continue;
    }
    if (!(k in target)) {
      target[k] = v;
    }
  }
  const existing = readContainer(full, target, container);
  target[container] = { ...existing, ...ourContainer };

  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, `${JSON.stringify(target, null, 2)}\n`);
  return ownedKeys;
};

const removeJsonKeys = async (
  dir: string,
  rel: string,
  container: string,
  keys: string[]
): Promise<void> => {
  const full = await resolveSafePath(dir, rel);
  const target = await readJsonObject(full, null);
  if (target === null) {
    return;
  }
  const current = target[container];
  if (current !== undefined && !isRecord(current)) {
    throw invalidState(full, `expected ${container} to be a JSON object`);
  }
  if (current) {
    const c = current;
    for (const key of keys) {
      c[key] = undefined;
    }
    if (Object.keys(c).length === 0) {
      target[container] = undefined;
    }
  }
  const remaining = Object.keys(target).filter(
    (k) => k !== "$schema" && target[k] !== undefined
  );
  return remaining.length === 0
    ? fs.rm(full, { force: true })
    : fs.writeFile(full, `${JSON.stringify(target, null, 2)}\n`);
};

const preflightInstallTarget = async (
  base: string,
  target: InstallTargetInput,
  priorTarget: InstalledTarget | undefined
): Promise<void> => {
  await resolveSafeDirectory(base, target.dir);
  await Promise.all(
    target.files.map((file) =>
      resolveSafePath(target.dir, normalize(file.path))
    )
  );
  if (priorTarget) {
    await Promise.all([
      ...priorTarget.files.map((file) =>
        resolveSafePath(target.dir, normalize(file))
      ),
      ...priorTarget.json.map((json) =>
        resolveSafePath(target.dir, normalize(json.file))
      ),
    ]);
  }

  const emittedJsonEntries = await Promise.all(
    target.files.map(async (file): Promise<[string, string[]] | undefined> => {
      const rel = normalize(file.path);
      const container = MERGEABLE[rel];
      if (!container) {
        return undefined;
      }
      const full = await resolveSafePath(target.dir, rel);
      const ours = parseJsonObject(full, file.contents);
      const keys = Object.keys(readContainer(full, ours, container));
      const existing = await readJsonObject(full, {});
      readContainer(full, existing, container);
      return [rel, keys];
    })
  );
  const emittedJson = new Map(
    emittedJsonEntries.filter(
      (entry): entry is [string, string[]] => entry !== undefined
    )
  );

  await Promise.all(
    (priorTarget?.json ?? []).map(async (oldJson) => {
      const stale = oldJson.keys.filter(
        (key) => !emittedJson.get(oldJson.file)?.includes(key)
      );
      if (stale.length === 0) {
        return;
      }
      const full = await resolveSafePath(target.dir, oldJson.file);
      const existing = await readJsonObject(full, null);
      if (existing !== null) {
        readContainer(full, existing, oldJson.container);
      }
    })
  );
};

const validateStoredTarget = async (
  base: string,
  target: InstalledTarget
): Promise<void> => {
  await resolveSafeDirectory(base, target.dir);
  await Promise.all([
    ...target.files.map((file) => resolveSafePath(target.dir, normalize(file))),
    ...target.json.map((json) =>
      resolveSafePath(target.dir, normalize(json.file))
    ),
  ]);
};

const preflightUninstall = async (
  base: string,
  targets: InstalledTarget[]
): Promise<void> => {
  await Promise.all(
    targets.map(async (target) => {
      await validateStoredTarget(base, target);
      await Promise.all(
        target.json.map(async (json) => {
          const safeFile = await resolveSafePath(target.dir, json.file);
          const existing = await readJsonObject(safeFile, null);
          if (existing !== null) {
            readContainer(safeFile, existing, json.container);
          }
        })
      );
    })
  );
};

export interface InstallTargetInput {
  harness: HarnessId;
  displayName: string;
  dir: string;
  files: OutputFile[];
}

export interface InstallSummary {
  harness: HarnessId;
  displayName: string;
  dir: string;
  written: number;
  merged: number;
  removed: number;
}

const processTarget = async (
  target: InstallTargetInput,
  priorTarget: InstalledTarget | undefined
): Promise<{ summary: InstallSummary; newTarget: InstalledTarget }> => {
  const summary: InstallSummary = {
    dir: target.dir,
    displayName: target.displayName,
    harness: target.harness,
    merged: 0,
    removed: 0,
    written: 0,
  };
  const ownedFiles: string[] = [];
  const ownedJson: OwnedJson[] = [];
  const emittedPaths = new Set(target.files.map((f) => normalize(f.path)));

  const fileResults = await Promise.all(
    target.files.map(async (file) => {
      const rel = normalize(file.path);
      const container = MERGEABLE[rel];
      if (container) {
        const keys = await mergeJson(target.dir, rel, container, file.contents);
        return { container, keys, rel, type: "json" as const };
      }
      await writePlain(target.dir, rel, file);
      return { rel, type: "plain" as const };
    })
  );
  for (const result of fileResults) {
    if (result.type === "json") {
      ownedJson.push({
        container: result.container,
        file: result.rel,
        keys: result.keys,
      });
      summary.merged += 1;
    } else {
      ownedFiles.push(result.rel);
      summary.written += 1;
    }
  }

  if (priorTarget) {
    const removals = priorTarget.files
      .filter((oldFile) => !emittedPaths.has(oldFile))
      .map(async (oldFile) => {
        await fs.rm(await resolveSafePath(target.dir, oldFile), {
          force: true,
        });
        return 1;
      });
    const removedCount = await Promise.all(removals);
    summary.removed += removedCount.length;

    const jsonRemovals = priorTarget.json.map(async (oldJson) => {
      const stillEmitted = emittedPaths.has(oldJson.file);
      const nowKeys = stillEmitted
        ? (ownedJson.find((j) => j.file === oldJson.file)?.keys ?? [])
        : [];
      const stale = oldJson.keys.filter((k) => !nowKeys.includes(k));
      if (stale.length > 0) {
        await removeJsonKeys(
          target.dir,
          oldJson.file,
          oldJson.container,
          stale
        );
        return stale.length;
      }
      return 0;
    });
    const jsonRemoved = await Promise.all(jsonRemovals);
    summary.removed += jsonRemoved.reduce((a, b) => a + b, 0);
  }

  return {
    newTarget: {
      dir: target.dir,
      files: ownedFiles,
      harness: target.harness,
      json: ownedJson,
    },
    summary,
  };
};

export const installPlugin = async (
  base: string,
  pluginId: string,
  targets: InstallTargetInput[]
): Promise<InstallSummary[]> => {
  const manifest = await readManifest(base);
  const prior = manifest.plugins[pluginId]?.targets ?? [];

  await Promise.all(prior.map((target) => validateStoredTarget(base, target)));
  await Promise.all(
    targets.map((target) => {
      const priorTarget = prior.find((t) => t.harness === target.harness);
      return preflightInstallTarget(base, target, priorTarget);
    })
  );

  const results = await Promise.all(
    targets.map((target) => {
      const priorTarget = prior.find((t) => t.harness === target.harness);
      return processTarget(target, priorTarget);
    })
  );

  const summaries = results.map((r) => r.summary);
  const newTargets = results.map((r) => r.newTarget);

  const touched = new Set(newTargets.map((t) => t.harness));
  const preserved = prior.filter((t) => !touched.has(t.harness));
  manifest.plugins[pluginId] = { targets: [...newTargets, ...preserved] };
  await writeManifest(base, manifest);
  return summaries;
};

export interface UninstallSummary {
  harness: HarnessId;
  dir: string;
  removed: number;
}

export const uninstallPlugin = async (
  base: string,
  pluginId: string
): Promise<UninstallSummary[]> => {
  const manifest = await readManifest(base);
  const entry = manifest.plugins[pluginId];
  if (!entry) {
    return [];
  }

  await preflightUninstall(base, entry.targets);

  const summaries = await Promise.all(
    entry.targets.map(async (target) => {
      const fileRms = target.files.map(async (rel) =>
        fs.rm(await resolveSafePath(target.dir, rel), { force: true })
      );
      const jsonRms = target.json.map((json) =>
        removeJsonKeys(target.dir, json.file, json.container, json.keys)
      );
      await Promise.all([...fileRms, ...jsonRms]);
      const removed =
        target.files.length +
        target.json.reduce((sum, json) => sum + json.keys.length, 0);
      return { dir: target.dir, harness: target.harness, removed } as const;
    })
  );

  manifest.plugins = Object.fromEntries(
    Object.entries(manifest.plugins).filter(([key]) => key !== pluginId)
  ) as Manifest["plugins"];
  await writeManifest(base, manifest);
  return summaries;
};

export const listInstalled = async (base: string): Promise<string[]> => {
  const manifest = await readManifest(base);
  return Object.keys(manifest.plugins);
};
