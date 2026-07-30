/* eslint-disable no-await-in-loop, no-bitwise */
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { isPathInside } from "../../core/paths.js";
import type { ExpectedFileState, TransactionOptions } from "./types.js";

const PRIVATE_FILE_MODE = 0o600;

export interface AbsentSnapshot {
  exists: false;
}

export interface PresentSnapshot {
  exists: true;
  hash: string;
  mode: number;
  file: string;
}

export type Snapshot = AbsentSnapshot | PresentSnapshot;

export const hash = (contents: Buffer): string =>
  createHash("sha256").update(contents).digest("hex");

export const expectedFileState = (
  contents: Buffer | null,
  mode?: number
): ExpectedFileState => {
  if (contents === null) {
    if (mode !== undefined) {
      throw new Error("an absent expected file cannot have a mode");
    }
    return { exists: false };
  }
  if (
    mode === undefined ||
    !Number.isInteger(mode) ||
    mode < 0 ||
    mode > 0o777
  ) {
    throw new Error("an expected file mode must contain permission bits");
  }
  return { exists: true, hash: hash(contents), mode };
};

export const transactionError = (
  phase: string,
  logicalPath: string,
  message: string,
  cause?: unknown
): Error =>
  new Error(
    `install transaction ${phase} failed at ${logicalPath}: ${message}`,
    cause === undefined ? undefined : { cause }
  );

export const readBuffer = async (file: string): Promise<Buffer | null> => {
  try {
    return await fs.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

export const readJson = async (file: string): Promise<unknown> => {
  let raw: Buffer;
  try {
    raw = await fs.readFile(file);
  } catch (error) {
    throw transactionError("read", file, (error as Error).message, error);
  }
  try {
    return JSON.parse(raw.toString()) as unknown;
  } catch (error) {
    throw transactionError(
      "validate",
      file,
      `malformed JSON: ${(error as Error).message}`,
      error
    );
  }
};

export const fsyncDirectory = async (directory: string): Promise<void> => {
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
  try {
    handle = await fs.open(directory, "r");
    await handle.sync();
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== "EINVAL" && code !== "ENOTSUP") {
      throw error;
    }
  } finally {
    await handle?.close();
  }
};

export const writePrivateFile = async (
  file: string,
  contents: Buffer
): Promise<void> => {
  const handle = await fs.open(file, "wx", PRIVATE_FILE_MODE);
  try {
    await handle.writeFile(contents);
    await handle.chmod(PRIVATE_FILE_MODE);
    await handle.sync();
  } finally {
    await handle.close();
  }
};

export const atomicWrite = async (
  file: string,
  contents: Buffer,
  mode: number,
  options?: TransactionOptions,
  logicalPath?: string,
  temporaryName?: string
): Promise<void> => {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true });
  const temporary = path.join(
    directory,
    temporaryName ?? `.soubi-tmp-${randomBytes(16).toString("hex")}`
  );
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
  try {
    handle = await fs.open(temporary, "wx", PRIVATE_FILE_MODE);
    await handle.writeFile(contents);
    if (logicalPath) {
      await options?.onPhase?.({ logicalPath, phase: "before-chmod" });
    }
    await handle.chmod(mode);
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (logicalPath) {
      await options?.onPhase?.({ logicalPath, phase: "before-rename" });
    }
    await fs.rename(temporary, file);
    await fsyncDirectory(directory);
  } catch (error) {
    await handle?.close();
    await fs.rm(temporary, { force: true }).catch(() => false);
    throw error;
  }
};

export const modeBits = (mode: number | bigint): number => Number(mode) & 0o777;

export const statRegular = async (
  file: string,
  logicalPath: string
): Promise<Awaited<ReturnType<typeof fs.stat>> | null> => {
  try {
    const state = await fs.stat(file);
    if (!state.isFile()) {
      throw transactionError(
        "snapshot",
        logicalPath,
        "destination is not a regular file"
      );
    }
    return state;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

export const currentSnapshot = async (
  file: string,
  logicalPath: string
): Promise<ExpectedFileState> => {
  const state = await statRegular(file, logicalPath);
  if (state === null) {
    return { exists: false };
  }
  const contents = await fs.readFile(file);
  return { exists: true, hash: hash(contents), mode: modeBits(state.mode) };
};

export const snapshotMatches = (
  actual: ExpectedFileState,
  expected: Snapshot
): boolean =>
  actual.exists === expected.exists &&
  (!actual.exists ||
    (expected.exists &&
      actual.hash === expected.hash &&
      actual.mode === expected.mode));

export const snapshotMetadataMatches = (
  actual: Snapshot,
  expected: ExpectedFileState
): boolean =>
  actual.exists === expected.exists &&
  (!actual.exists ||
    (expected.exists &&
      actual.hash === expected.hash &&
      actual.mode === expected.mode));

export const stateName = (snapshot: Snapshot | ExpectedFileState): string =>
  snapshot.exists
    ? `${snapshot.hash} mode ${snapshot.mode.toString(8)}`
    : "absent";

export const assertSnapshot = async (
  file: string,
  logicalPath: string,
  expected: Snapshot,
  phase: string
): Promise<void> => {
  const actual = await currentSnapshot(file, logicalPath);
  if (!snapshotMatches(actual, expected)) {
    throw transactionError(
      phase,
      logicalPath,
      `expected ${stateName(expected)}, found ${stateName(actual)}`
    );
  }
};

export const realBase = async (base: string): Promise<string> => {
  const resolved = path.resolve(base);
  await fs.mkdir(resolved, { recursive: true });
  return fs.realpath(resolved);
};

export const canonicalizeTarget = async (
  base: string,
  absolutePath: string,
  logicalPath: string,
  seen = new Set<string>(),
  reachedThroughSymlink = false
): Promise<string> => {
  const baseReal = await realBase(base);
  const lexicalBase = path.resolve(base);
  const lexical = path.resolve(absolutePath);
  if (seen.has(lexical)) {
    throw transactionError(
      "containment",
      logicalPath,
      "symlink topology contains a cycle"
    );
  }
  seen.add(lexical);
  if (!reachedThroughSymlink && !isPathInside(lexicalBase, lexical)) {
    throw transactionError(
      "containment",
      logicalPath,
      `destination is outside base ${lexicalBase}`
    );
  }
  try {
    const lexicalState = await fs.lstat(lexical);
    if (lexicalState.isSymbolicLink()) {
      const link = await fs.readlink(lexical);
      return canonicalizeTarget(
        base,
        path.resolve(path.dirname(lexical), link),
        logicalPath,
        seen,
        true
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw transactionError(
        "containment",
        logicalPath,
        (error as Error).message,
        error
      );
    }
  }
  const suffix: string[] = [];
  let cursor = lexical;
  let resolvedAncestor: string | undefined;
  while (resolvedAncestor === undefined) {
    try {
      resolvedAncestor = await fs.realpath(cursor);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw transactionError(
          "containment",
          logicalPath,
          (error as Error).message,
          error
        );
      }
      const parent = path.dirname(cursor);
      if (parent === cursor) {
        throw transactionError(
          "containment",
          logicalPath,
          "cannot resolve an existing ancestor"
        );
      }
      suffix.unshift(path.basename(cursor));
      cursor = parent;
    }
  }
  const target = path.resolve(resolvedAncestor, ...suffix);
  if (!isPathInside(baseReal, target)) {
    throw transactionError(
      "containment",
      logicalPath,
      `canonical destination escapes base ${baseReal}`
    );
  }
  return target;
};

export const relativeTarget = async (
  base: string,
  target: string,
  logicalPath: string
): Promise<string> => {
  const baseReal = await realBase(base);
  if (!isPathInside(baseReal, target)) {
    throw transactionError(
      "containment",
      logicalPath,
      `canonical destination escapes base ${baseReal}`
    );
  }
  return path.relative(baseReal, target).split(path.sep).join("/");
};
