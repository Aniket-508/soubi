import { promises as fs } from "node:fs";
import path from "node:path";

import type { HarnessId, OutputFile } from "./core/index.js";

const MANIFEST_REL = path.join(".soubi", "manifest.json");

const MERGEABLE: Record<string, string> = {
  [path.join(".amp", "settings.json")]: "amp.mcpServers",
  [path.join(".cursor", "mcp.json")]: "mcpServers",
  [path.join(".kiro", "settings", "mcp.json")]: "mcpServers",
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

const normalize = (p: string): string => p.split("/").join(path.sep);

const readManifest = async (base: string): Promise<Manifest> => {
  const file = path.join(base, MANIFEST_REL);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const parsed = JSON.parse(raw) as Manifest;
    if (parsed?.plugins) {
      return parsed;
    }
  } catch {
    void 0;
  }
  return { plugins: {}, version: 1 };
};

const writeManifest = async (
  base: string,
  manifest: Manifest
): Promise<void> => {
  const file = path.join(base, MANIFEST_REL);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
};

const writePlain = async (
  dir: string,
  rel: string,
  file: OutputFile
): Promise<void> => {
  const full = path.join(dir, rel);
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
  const full = path.join(dir, rel);
  const ours = JSON.parse(contents.toString());
  const ourContainer = (ours?.[container] ?? {}) as Record<string, unknown>;
  const ownedKeys = Object.keys(ourContainer);

  let target: Record<string, unknown> = {};
  try {
    target = JSON.parse(await fs.readFile(full, "utf-8"));
  } catch {
    target = {};
  }
  for (const [k, v] of Object.entries(ours)) {
    if (k === container) {
      continue;
    }
    if (!(k in target)) {
      target[k] = v;
    }
  }
  const existing = (target[container] as Record<string, unknown>) ?? {};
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
  const full = path.join(dir, rel);
  let target: Record<string, unknown>;
  try {
    target = JSON.parse(await fs.readFile(full, "utf-8"));
  } catch {
    return;
  }
  const c = target[container] as Record<string, unknown> | undefined;
  if (c) {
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
        await fs.rm(path.join(target.dir, oldFile), { force: true });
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

  const summaries = await Promise.all(
    entry.targets.map(async (target) => {
      const fileRms = target.files.map((rel) =>
        fs.rm(path.join(target.dir, rel), { force: true })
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
