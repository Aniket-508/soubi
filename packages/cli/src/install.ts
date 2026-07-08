/**
 * Non-destructive, idempotent install/uninstall.
 *
 * ap-sdk's installer clobbers the destination. Soubi instead:
 *   - writes a per-destination manifest (`.soubi/manifest.json`) recording every
 *     file (and every JSON sub-key) a plugin owns,
 *   - merges id-keyed JSON config (`.mcp.json` mcpServers, `opencode.json` mcp)
 *     into whatever is already there instead of overwriting it,
 *   - on reinstall, removes only the files/keys the plugin previously owned but
 *     no longer emits (never touching files it doesn't own),
 *   - supports a clean `uninstall` that removes exactly what it wrote.
 */

import { promises as fs } from "node:fs";
import path from "node:path";

import type { HarnessId, OutputFile } from "@soubi/core";

const MANIFEST_REL = path.join(".soubi", "manifest.json");

/** JSON files whose top-level container is merged id-keyed rather than replaced. */
const MERGEABLE: Record<string, string> = {
  ".mcp.json": "mcpServers",
  "opencode.json": "mcp",
  [path.join(".cursor", "mcp.json")]: "mcpServers",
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

async function readManifest(base: string): Promise<Manifest> {
  const file = path.join(base, MANIFEST_REL);
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Manifest;
    if (parsed && parsed.plugins) return parsed;
  } catch {
    /* no manifest yet */
  }
  return { version: 1, plugins: {} };
}

async function writeManifest(base: string, manifest: Manifest): Promise<void> {
  const file = path.join(base, MANIFEST_REL);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(manifest, null, 2) + "\n");
}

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

/**
 * Install one plugin's compiled targets under `base`, merging id-keyed JSON and
 * pruning previously-owned artifacts that are no longer emitted.
 */
export async function installPlugin(
  base: string,
  pluginId: string,
  targets: InstallTargetInput[],
): Promise<InstallSummary[]> {
  const manifest = await readManifest(base);
  const prior = manifest.plugins[pluginId]?.targets ?? [];
  const summaries: InstallSummary[] = [];
  const newTargets: InstalledTarget[] = [];

  for (const target of targets) {
    const priorTarget = prior.find((t) => t.harness === target.harness);
    const summary: InstallSummary = {
      harness: target.harness,
      displayName: target.displayName,
      dir: target.dir,
      written: 0,
      merged: 0,
      removed: 0,
    };
    const ownedFiles: string[] = [];
    const ownedJson: OwnedJson[] = [];
    const emittedPaths = new Set(target.files.map((f) => normalize(f.path)));

    for (const file of target.files) {
      const rel = normalize(file.path);
      const container = MERGEABLE[rel];
      if (container) {
        const keys = await mergeJson(target.dir, rel, container, file.contents);
        ownedJson.push({ file: rel, container, keys });
        summary.merged++;
      } else {
        await writePlain(target.dir, rel, file);
        ownedFiles.push(rel);
        summary.written++;
      }
    }

    // Prune files this plugin previously owned but no longer emits.
    if (priorTarget) {
      for (const oldFile of priorTarget.files) {
        if (!emittedPaths.has(oldFile)) {
          await fs.rm(path.join(target.dir, oldFile), { force: true });
          summary.removed++;
        }
      }
      // Prune JSON keys no longer present.
      for (const oldJson of priorTarget.json) {
        const stillEmitted = emittedPaths.has(oldJson.file);
        const nowKeys = stillEmitted
          ? (ownedJson.find((j) => j.file === oldJson.file)?.keys ?? [])
          : [];
        const stale = oldJson.keys.filter((k) => !nowKeys.includes(k));
        if (stale.length > 0) {
          await removeJsonKeys(target.dir, oldJson.file, oldJson.container, stale);
          summary.removed += stale.length;
        }
      }
    }

    newTargets.push({
      harness: target.harness,
      dir: target.dir,
      files: ownedFiles,
      json: ownedJson,
    });
    summaries.push(summary);
  }

  // Preserve manifest entries for harnesses not touched by this install so a
  // partial reinstall (e.g. --harness claude) doesn't orphan other targets.
  const touched = new Set(newTargets.map((t) => t.harness));
  const preserved = prior.filter((t) => !touched.has(t.harness));
  manifest.plugins[pluginId] = { targets: [...newTargets, ...preserved] };
  await writeManifest(base, manifest);
  return summaries;
}

export interface UninstallSummary {
  harness: HarnessId;
  dir: string;
  removed: number;
}

/** Remove exactly what `installPlugin` wrote for `pluginId` under `base`. */
export async function uninstallPlugin(
  base: string,
  pluginId: string,
): Promise<UninstallSummary[]> {
  const manifest = await readManifest(base);
  const entry = manifest.plugins[pluginId];
  if (!entry) return [];
  const summaries: UninstallSummary[] = [];

  for (const target of entry.targets) {
    let removed = 0;
    for (const rel of target.files) {
      await fs.rm(path.join(target.dir, rel), { force: true });
      removed++;
    }
    for (const json of target.json) {
      await removeJsonKeys(target.dir, json.file, json.container, json.keys);
      removed += json.keys.length;
    }
    summaries.push({ harness: target.harness, dir: target.dir, removed });
  }

  delete manifest.plugins[pluginId];
  await writeManifest(base, manifest);
  return summaries;
}

export async function listInstalled(base: string): Promise<string[]> {
  const manifest = await readManifest(base);
  return Object.keys(manifest.plugins);
}

/* -------------------------------------------------------------------------- */

function normalize(p: string): string {
  return p.split("/").join(path.sep);
}

async function writePlain(
  dir: string,
  rel: string,
  file: OutputFile,
): Promise<void> {
  const full = path.join(dir, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, file.contents);
  if (file.executable) await fs.chmod(full, 0o755).catch(() => {});
}

/** Merge our container keys into an existing JSON file; return the keys we own. */
async function mergeJson(
  dir: string,
  rel: string,
  container: string,
  contents: string | Buffer,
): Promise<string[]> {
  const full = path.join(dir, rel);
  const ours = JSON.parse(contents.toString());
  const ourContainer = (ours?.[container] ?? {}) as Record<string, unknown>;
  const ownedKeys = Object.keys(ourContainer);

  let target: Record<string, unknown> = {};
  try {
    target = JSON.parse(await fs.readFile(full, "utf8"));
  } catch {
    target = {};
  }
  // Preserve any top-level keys we emit (e.g. $schema) without clobbering.
  for (const [k, v] of Object.entries(ours)) {
    if (k === container) continue;
    if (!(k in target)) target[k] = v;
  }
  const existing = (target[container] as Record<string, unknown>) ?? {};
  target[container] = { ...existing, ...ourContainer };

  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, JSON.stringify(target, null, 2) + "\n");
  return ownedKeys;
}

async function removeJsonKeys(
  dir: string,
  rel: string,
  container: string,
  keys: string[],
): Promise<void> {
  const full = path.join(dir, rel);
  let target: Record<string, unknown>;
  try {
    target = JSON.parse(await fs.readFile(full, "utf8"));
  } catch {
    return;
  }
  const c = target[container] as Record<string, unknown> | undefined;
  if (c) {
    for (const key of keys) delete c[key];
    if (Object.keys(c).length === 0) delete target[container];
  }
  // If nothing meaningful is left, remove the file entirely.
  const remaining = Object.keys(target).filter((k) => k !== "$schema");
  if (remaining.length === 0) {
    await fs.rm(full, { force: true });
  } else {
    await fs.writeFile(full, JSON.stringify(target, null, 2) + "\n");
  }
}
