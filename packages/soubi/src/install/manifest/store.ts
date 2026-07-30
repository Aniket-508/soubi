import { promises as fs } from "node:fs";

import { resolveSafePath } from "../filesystem/paths.js";
import { expectedFileState } from "../transaction/engine.js";
import type { ExpectedFileState } from "../transaction/engine.js";
import { invalidInstallState, validateManifest } from "./ownership.js";
import type { ManifestV2 } from "./ownership.js";

const MANIFEST_RELATIVE_PATH = ".soubi/manifest.json";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const parseJsonObject = (
  file: string,
  contents: string | Buffer
): Record<string, unknown> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents.toString());
  } catch (error) {
    throw new Error(
      `cannot parse JSON at ${file}: ${(error as Error).message}`,
      { cause: error }
    );
  }
  if (!isRecord(parsed)) {
    throw invalidInstallState(file, "expected a JSON object");
  }
  return parsed;
};

export const readFileIfPresent = async (
  file: string
): Promise<Buffer | null> => {
  try {
    return await fs.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw new Error(`cannot read ${file}: ${(error as Error).message}`, {
      cause: error,
    });
  }
};

export interface ReadManifestState {
  contents: Buffer | null;
  expected: ExpectedFileState;
  manifest: ManifestV2;
}

export const readManifestState = async (
  base: string
): Promise<ReadManifestState> => {
  const file = await resolveSafePath(base, MANIFEST_RELATIVE_PATH);
  const raw = await readFileIfPresent(file);
  if (raw === null) {
    return {
      contents: null,
      expected: expectedFileState(null),
      manifest: { plugins: {}, version: 2 },
    };
  }
  let mode: number;
  try {
    const stats = await fs.stat(file);
    mode = stats.mode % 0o1000;
  } catch (error) {
    throw new Error(`cannot inspect ${file}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  return {
    contents: raw,
    expected: expectedFileState(raw, mode),
    manifest: validateManifest(file, parseJsonObject(file, raw)),
  };
};

export const readManifest = async (base: string): Promise<ManifestV2> => {
  const state = await readManifestState(base);
  return state.manifest;
};

export const manifestBytes = (manifest: ManifestV2): Buffer =>
  Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
