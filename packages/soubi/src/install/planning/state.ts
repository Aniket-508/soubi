/* eslint-disable no-await-in-loop */
import { promises as fs } from "node:fs";
import path from "node:path";

import type { HarnessId } from "../../core/types.js";
import { resolveSafePath } from "../filesystem/paths.js";
import type {
  InstalledTargetV2,
  ManifestV2,
  OwnedArtifact,
  OwnedJsonContainer,
  OwnedTargetV2,
} from "../manifest/ownership.js";
import { readFileIfPresent } from "../manifest/store.js";
import { expectedFileState } from "../transaction/engine.js";
import type { TransactionMutation } from "../transaction/types.js";

export interface ClaimedOwnership {
  artifacts: Set<string>;
  files: Set<string>;
  jsonTopLevel: Set<string>;
  jsonValues: Set<string>;
}

const claimKey = (...parts: string[]): string => parts.join("\0");

export const emptyClaimedOwnership = (): ClaimedOwnership => ({
  artifacts: new Set(),
  files: new Set(),
  jsonTopLevel: new Set(),
  jsonValues: new Set(),
});

export const addTargetOwnership = async (
  claimed: ClaimedOwnership,
  target: OwnedTargetV2
): Promise<void> => {
  for (const artifact of target.artifacts) {
    const full = await resolveSafePath(target.dir, artifact.path);
    claimed.artifacts.add(full);
    claimed.files.add(full);
  }
  for (const entry of target.json) {
    const full = await resolveSafePath(target.dir, entry.file);
    claimed.files.add(full);
    for (const value of entry.values) {
      claimed.jsonValues.add(claimKey(full, entry.container, value.key));
    }
    for (const value of entry.topLevel) {
      claimed.jsonTopLevel.add(claimKey(full, value.key));
    }
  }
};

export const maskPriorOwnership = async (
  prior: InstalledTargetV2 | undefined,
  claimed: ClaimedOwnership
): Promise<InstalledTargetV2 | undefined> => {
  if (!prior || prior.format === "legacy-v1") {
    return prior;
  }
  const artifacts: OwnedArtifact[] = [];
  for (const artifact of prior.artifacts) {
    const full = await resolveSafePath(prior.dir, artifact.path);
    if (!claimed.files.has(full)) {
      artifacts.push(artifact);
    }
  }
  const json: OwnedJsonContainer[] = [];
  for (const entry of prior.json) {
    const full = await resolveSafePath(prior.dir, entry.file);
    if (claimed.artifacts.has(full)) {
      continue;
    }
    json.push({
      ...entry,
      topLevel: entry.topLevel.filter(
        (value) => !claimed.jsonTopLevel.has(claimKey(full, value.key))
      ),
      values: entry.values.filter(
        (value) =>
          !claimed.jsonValues.has(claimKey(full, entry.container, value.key))
      ),
    });
  }
  return { ...prior, artifacts, json };
};

interface VirtualFiles {
  current: Map<string, Buffer | null>;
  initial: Map<string, Buffer | null>;
  initialModes: Map<string, number>;
  modes: Map<string, 0o644 | 0o755>;
  touched: Set<string>;
}

export type ReadCurrent = (file: string) => Promise<Buffer | null>;

export const createVirtualFiles = (): {
  files: VirtualFiles;
  readCurrent: ReadCurrent;
} => {
  const files: VirtualFiles = {
    current: new Map(),
    initial: new Map(),
    initialModes: new Map(),
    modes: new Map(),
    touched: new Set(),
  };
  const readCurrent: ReadCurrent = async (file) => {
    if (!files.current.has(file)) {
      const contents = await readFileIfPresent(file);
      files.initial.set(file, contents);
      files.current.set(file, contents);
      if (contents !== null) {
        const state = await fs.stat(file);
        files.initialModes.set(file, state.mode % 0o1000);
      }
    }
    return files.current.get(file) ?? null;
  };
  return { files, readCurrent };
};

export const applyPlanVirtually = async (
  plan: {
    deletes: string[];
    writes: {
      file: string;
      contents: string | Buffer;
      mode?: 0o644 | 0o755;
    }[];
  },
  files: VirtualFiles,
  readCurrent: ReadCurrent
): Promise<void> => {
  for (const write of plan.writes) {
    await readCurrent(write.file);
    files.current.set(write.file, Buffer.from(write.contents));
    files.touched.add(write.file);
    if (write.mode !== undefined) {
      files.modes.set(write.file, write.mode);
    }
  }
  for (const file of plan.deletes) {
    await readCurrent(file);
    files.current.set(file, null);
    files.touched.add(file);
    files.modes.delete(file);
  }
};

export const virtualMutations = (
  base: string,
  files: VirtualFiles
): TransactionMutation[] => {
  const mutations: TransactionMutation[] = [];
  for (const file of files.touched) {
    const initial = files.initial.get(file) ?? null;
    const current = files.current.get(file) ?? null;
    const initialMode = files.initialModes.get(file);
    const finalMode = files.modes.get(file) ?? initialMode ?? 0o644;
    const logicalPath = path
      .relative(path.resolve(base), path.resolve(file))
      .split(path.sep)
      .join("/");
    if (current === null) {
      if (initial !== null) {
        mutations.push({
          absolutePath: file,
          after: null,
          expected: expectedFileState(initial, initialMode),
          logicalPath,
        });
      }
      continue;
    }
    if (
      initial === null ||
      !initial.equals(current) ||
      initialMode !== finalMode
    ) {
      mutations.push({
        absolutePath: file,
        after: { contents: current, mode: finalMode },
        expected: expectedFileState(initial, initialMode),
        logicalPath,
      });
    }
  }
  return mutations.toSorted((left, right) =>
    left.logicalPath.localeCompare(right.logicalPath)
  );
};

export const planningManifestFor = (
  manifest: ManifestV2,
  pluginId: string,
  selected: Set<HarnessId>
): ManifestV2 => {
  const plugins = Object.fromEntries(
    Object.entries(manifest.plugins).filter(([id]) => id !== pluginId)
  );
  const siblings =
    manifest.plugins[pluginId]?.targets.filter(
      (target) => !selected.has(target.harness)
    ) ?? [];
  if (siblings.length > 0) {
    let alias = `${pluginId}#soubi-siblings`;
    while (plugins[alias] !== undefined) {
      alias = `${alias}#`;
    }
    plugins[alias] = { targets: siblings };
  }
  return { plugins, version: 2 };
};

export const addPlanningOwner = (
  manifest: ManifestV2,
  target: OwnedTargetV2,
  index: number
): void => {
  let alias = `#soubi-batch-${index}`;
  while (manifest.plugins[alias] !== undefined) {
    alias = `${alias}#`;
  }
  manifest.plugins[alias] = { targets: [target] };
};
