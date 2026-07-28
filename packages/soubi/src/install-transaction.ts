/* eslint-disable @typescript-eslint/no-non-null-assertion, complexity, no-await-in-loop, no-bitwise, no-use-before-define, prefer-destructuring, sort-keys, unicorn/no-await-expression-member, unicorn/prefer-structured-clone */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import type { Dirent } from "node:fs";
import os from "node:os";
import path from "node:path";

import { isPathInside } from "./core/paths.js";
import { resolveSafePath } from "./path-safety.js";

const JOURNAL_VERSION = 1;
const LOCK_VERSION = 1;
const INTERNAL_DIRECTORY = ".soubi";
const LOCK_NAME = "install.lock";
const MANIFEST_NAME = "manifest.json";
const TRANSACTIONS_NAME = "transactions";
const PRIVATE_DIRECTORY_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const MANIFEST_MODE = 0o644;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

type Operation = "install" | "uninstall";
type JournalState = "prepared" | "applying" | "manifest-committed";

interface AbsentSnapshot {
  exists: false;
}

interface PresentSnapshot {
  exists: true;
  hash: string;
  mode: number;
  file: string;
}

type Snapshot = AbsentSnapshot | PresentSnapshot;
type SnapshotState =
  | { exists: false }
  | { exists: true; hash: string; mode: number };

export type ExpectedFileState = SnapshotState;

interface JournalMutation {
  logicalPath: string;
  targetPath: string;
  before: Snapshot;
  after: Snapshot;
}

interface JournalManifest {
  logicalPath: string;
  targetPath: string;
  before: Snapshot;
  after: PresentSnapshot;
}

interface TransactionJournal {
  version: 1;
  id: string;
  operation: Operation;
  pluginId: string;
  createdAt: string;
  state: JournalState;
  mutations: JournalMutation[];
  manifest: JournalManifest;
}

interface LockRecord {
  version: 1;
  token: string;
  pid: number;
  hostname: string;
  startedAt: string;
}

export interface TransactionMutation {
  logicalPath: string;
  absolutePath: string;
  expected: ExpectedFileState;
  after: { contents: Buffer; mode: number } | null;
}

export interface TransactionPhase {
  phase: string;
  logicalPath?: string;
  index?: number;
}

export interface TransactionOptions {
  onPhase?: (event: TransactionPhase) => void | Promise<void>;
}

export interface InstallLock {
  token: string;
  lockPath: string;
  claimedStalePath?: string;
  claimedStaleToken?: string;
}

const exactKeys = (value: Record<string, unknown>, keys: string[]): boolean =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => key in value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

const isOpaqueFile = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z][a-z0-9-]*$/u.test(value);

const hash = (contents: Buffer): string =>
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

const transactionError = (
  phase: string,
  logicalPath: string,
  message: string,
  cause?: unknown
): Error =>
  new Error(
    `install transaction ${phase} failed at ${logicalPath}: ${message}`,
    cause === undefined ? undefined : { cause }
  );

const readBuffer = async (file: string): Promise<Buffer | null> => {
  try {
    return await fs.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

const readJson = async (file: string): Promise<unknown> => {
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

const fsyncDirectory = async (directory: string): Promise<void> => {
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
  try {
    handle = await fs.open(directory, "r");
    await handle.sync();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EINVAL" && code !== "ENOTSUP") {
      throw error;
    }
  } finally {
    await handle?.close();
  }
};

const writePrivateFile = async (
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

const atomicWrite = async (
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
      await phase(options, { logicalPath, phase: "before-chmod" });
    }
    await handle.chmod(mode);
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (logicalPath) {
      await phase(options, { logicalPath, phase: "before-rename" });
    }
    await fs.rename(temporary, file);
    await fsyncDirectory(directory);
  } catch (error) {
    await handle?.close();
    await fs.rm(temporary, { force: true }).catch(() => false);
    throw error;
  }
};

const atomicJournalWrite = async (
  file: string,
  journal: TransactionJournal
): Promise<void> => {
  await atomicWrite(
    file,
    Buffer.from(`${JSON.stringify(journal, null, 2)}\n`),
    PRIVATE_FILE_MODE,
    undefined,
    undefined,
    "journal.json.tmp"
  );
};

const modeBits = (mode: number | bigint): number => Number(mode) & 0o777;

const statRegular = async (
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

const currentSnapshot = async (
  file: string,
  logicalPath: string
): Promise<SnapshotState> => {
  const state = await statRegular(file, logicalPath);
  if (state === null) {
    return { exists: false };
  }
  const contents = await fs.readFile(file);
  return { exists: true, hash: hash(contents), mode: modeBits(state.mode) };
};

const snapshotMatches = (
  actual: Awaited<ReturnType<typeof currentSnapshot>>,
  expected: Snapshot
): boolean =>
  actual.exists === expected.exists &&
  (!actual.exists ||
    (expected.exists &&
      actual.hash === expected.hash &&
      actual.mode === expected.mode));

const snapshotMetadataMatches = (
  actual: Snapshot,
  expected: ExpectedFileState
): boolean =>
  actual.exists === expected.exists &&
  (!actual.exists ||
    (expected.exists &&
      actual.hash === expected.hash &&
      actual.mode === expected.mode));

const stateName = (snapshot: Snapshot | SnapshotState): string =>
  snapshot.exists
    ? `${snapshot.hash} mode ${snapshot.mode.toString(8)}`
    : "absent";

const assertSnapshot = async (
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

const realBase = async (base: string): Promise<string> => {
  const resolved = path.resolve(base);
  await fs.mkdir(resolved, { recursive: true });
  return fs.realpath(resolved);
};

const canonicalizeTarget = async (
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

const relativeTarget = async (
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

const targetFromJournal = async (
  base: string,
  mutation: Pick<JournalMutation, "logicalPath" | "targetPath">
): Promise<string> => {
  const baseReal = await realBase(base);
  const target = path.resolve(baseReal, ...mutation.targetPath.split("/"));
  if (!isPathInside(baseReal, target)) {
    throw transactionError(
      "recover-containment",
      mutation.logicalPath,
      "journal target escapes the selected base"
    );
  }
  const lexical = path.resolve(base, ...mutation.logicalPath.split("/"));
  const currentCanonical = await canonicalizeTarget(
    base,
    lexical,
    mutation.logicalPath
  );
  if (currentCanonical !== target) {
    throw transactionError(
      "recover-topology",
      mutation.logicalPath,
      "symlink topology no longer resolves to the recorded contained target"
    );
  }
  return target;
};

const validateSnapshot = (value: unknown, where: string): Snapshot => {
  if (!isRecord(value) || typeof value.exists !== "boolean") {
    throw new Error(`invalid transaction journal ${where}`);
  }
  if (value.exists === false && exactKeys(value, ["exists"])) {
    return { exists: false };
  }
  if (
    value.exists === true &&
    exactKeys(value, ["exists", "hash", "mode", "file"]) &&
    isHash(value.hash) &&
    Number.isInteger(value.mode) &&
    (value.mode as number) >= 0 &&
    (value.mode as number) <= 0o777 &&
    isOpaqueFile(value.file)
  ) {
    return {
      exists: true,
      file: value.file,
      hash: value.hash,
      mode: value.mode as number,
    };
  }
  throw new Error(`invalid transaction journal ${where}`);
};

const validateRelativePath = (value: unknown, where: string): string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.includes("\\") ||
    value.includes("\0") ||
    path.isAbsolute(value) ||
    value
      .split("/")
      .some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`invalid transaction journal ${where}`);
  }
  return value;
};

const validateJournal = (
  file: string,
  value: unknown,
  expectedId: string
): TransactionJournal => {
  try {
    if (
      !isRecord(value) ||
      !exactKeys(value, [
        "version",
        "id",
        "operation",
        "pluginId",
        "createdAt",
        "state",
        "mutations",
        "manifest",
      ]) ||
      value.version !== JOURNAL_VERSION ||
      value.id !== expectedId ||
      !UUID_PATTERN.test(value.id as string) ||
      (value.operation !== "install" && value.operation !== "uninstall") ||
      typeof value.pluginId !== "string" ||
      typeof value.createdAt !== "string" ||
      Number.isNaN(Date.parse(value.createdAt)) ||
      (value.state !== "prepared" &&
        value.state !== "applying" &&
        value.state !== "manifest-committed") ||
      !Array.isArray(value.mutations) ||
      !isRecord(value.manifest)
    ) {
      throw new Error("invalid envelope");
    }
    const mutations = value.mutations.map((entry, index): JournalMutation => {
      if (
        !isRecord(entry) ||
        !exactKeys(entry, ["logicalPath", "targetPath", "before", "after"])
      ) {
        throw new Error(`invalid mutations.${index}`);
      }
      return {
        after: validateSnapshot(entry.after, `mutations.${index}.after`),
        before: validateSnapshot(entry.before, `mutations.${index}.before`),
        logicalPath: validateRelativePath(
          entry.logicalPath,
          `mutations.${index}.logicalPath`
        ),
        targetPath: validateRelativePath(
          entry.targetPath,
          `mutations.${index}.targetPath`
        ),
      };
    });
    if (
      !exactKeys(value.manifest, [
        "logicalPath",
        "targetPath",
        "before",
        "after",
      ])
    ) {
      throw new Error("invalid manifest");
    }
    const manifestAfter = validateSnapshot(
      value.manifest.after,
      "manifest.after"
    );
    if (!manifestAfter.exists) {
      throw new Error("manifest.after must exist");
    }
    const manifest: JournalManifest = {
      after: manifestAfter,
      before: validateSnapshot(value.manifest.before, "manifest.before"),
      logicalPath: validateRelativePath(
        value.manifest.logicalPath,
        "manifest.logicalPath"
      ),
      targetPath: validateRelativePath(
        value.manifest.targetPath,
        "manifest.targetPath"
      ),
    };
    const logical = new Set(mutations.map((entry) => entry.logicalPath));
    const targets = new Set(mutations.map((entry) => entry.targetPath));
    if (
      logical.size !== mutations.length ||
      targets.size !== mutations.length ||
      logical.has(manifest.logicalPath) ||
      targets.has(manifest.targetPath)
    ) {
      throw new Error("duplicate destination");
    }
    return {
      createdAt: value.createdAt,
      id: value.id,
      manifest,
      mutations,
      operation: value.operation,
      pluginId: value.pluginId,
      state: value.state,
      version: 1,
    };
  } catch (error) {
    throw transactionError("validate", file, (error as Error).message, error);
  }
};

const validateLock = (file: string, value: unknown): LockRecord => {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["version", "token", "pid", "hostname", "startedAt"]) ||
    value.version !== LOCK_VERSION ||
    typeof value.token !== "string" ||
    !/^[a-f0-9-]{32,64}$/u.test(value.token) ||
    !Number.isSafeInteger(value.pid) ||
    (value.pid as number) <= 0 ||
    typeof value.hostname !== "string" ||
    value.hostname.length === 0 ||
    typeof value.startedAt !== "string" ||
    Number.isNaN(Date.parse(value.startedAt))
  ) {
    throw transactionError("lock-validate", file, "malformed lock record");
  }
  return {
    hostname: value.hostname,
    pid: value.pid as number,
    startedAt: value.startedAt,
    token: value.token,
    version: 1,
  };
};

const internalPath = (base: string, relative: string): Promise<string> =>
  resolveSafePath(base, `${INTERNAL_DIRECTORY}/${relative}`);

const writeLock = async (
  lockPath: string,
  record: LockRecord
): Promise<void> => {
  const handle = await fs.open(lockPath, "wx", PRIVATE_FILE_MODE);
  try {
    await handle.writeFile(`${JSON.stringify(record)}\n`);
    await handle.chmod(PRIVATE_FILE_MODE);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fsyncDirectory(path.dirname(lockPath));
};

const lockOwnerIsAlive = (record: LockRecord, lockPath: string): boolean => {
  if (record.hostname !== os.hostname()) {
    throw transactionError(
      "lock",
      lockPath,
      `another operation is recorded on host ${record.hostname}`
    );
  }
  try {
    process.kill(record.pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ESRCH") {
      return false;
    }
    if (code === "EPERM") {
      return true;
    }
    throw transactionError(
      "lock-liveness",
      lockPath,
      `cannot determine whether PID ${record.pid} is alive`,
      error
    );
  }
};

export const acquireInstallLock = async (
  base: string
): Promise<InstallLock> => {
  const soubi = await resolveSafePath(base, INTERNAL_DIRECTORY);
  await fs.mkdir(soubi, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  const lockPath = await internalPath(base, LOCK_NAME);
  const token = randomUUID();
  const record: LockRecord = {
    hostname: os.hostname(),
    pid: process.pid,
    startedAt: new Date().toISOString(),
    token,
    version: 1,
  };
  try {
    await writeLock(lockPath, record);
    return { lockPath, token };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw transactionError(
        "lock-create",
        lockPath,
        (error as Error).message,
        error
      );
    }
  }

  const existing = validateLock(lockPath, await readJson(lockPath));
  if (lockOwnerIsAlive(existing, lockPath)) {
    throw transactionError(
      "lock",
      lockPath,
      `another operation is active with PID ${existing.pid}`
    );
  }
  const claimedStalePath = `${lockPath}.recovery-${token}`;
  try {
    await fs.rename(lockPath, claimedStalePath);
    await fsyncDirectory(path.dirname(lockPath));
  } catch (error) {
    throw transactionError(
      "lock-claim",
      lockPath,
      "another process won stale-lock recovery",
      error
    );
  }
  try {
    await writeLock(lockPath, record);
  } catch (error) {
    await removeLockIfToken(claimedStalePath, existing.token);
    throw transactionError(
      "lock-create",
      lockPath,
      "could not create a lock after claiming the stale lock",
      error
    );
  }
  return {
    claimedStalePath,
    claimedStaleToken: existing.token,
    lockPath,
    token,
  };
};

const removeLockIfToken = async (
  file: string,
  token: string
): Promise<void> => {
  const raw = await readBuffer(file);
  if (raw === null) {
    return;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw.toString()) as unknown;
  } catch {
    return;
  }
  if (isRecord(value) && value.token === token) {
    await fs.rm(file, { force: true });
    await fsyncDirectory(path.dirname(file));
  }
};

export const releaseInstallLock = async (lock: InstallLock): Promise<void> => {
  await removeLockIfToken(lock.lockPath, lock.token);
  if (lock.claimedStalePath && lock.claimedStaleToken) {
    await removeLockIfToken(lock.claimedStalePath, lock.claimedStaleToken);
  }
};

const phase = async (
  options: TransactionOptions | undefined,
  event: TransactionPhase
): Promise<void> => {
  await options?.onPhase?.(event);
};

const snapshotTo = async (
  source: string,
  logicalPath: string,
  destinationDirectory: string,
  opaqueFile: string
): Promise<Snapshot> => {
  const state = await statRegular(source, logicalPath);
  if (state === null) {
    return { exists: false };
  }
  const contents = await fs.readFile(source);
  await writePrivateFile(path.join(destinationDirectory, opaqueFile), contents);
  return {
    exists: true,
    file: opaqueFile,
    hash: hash(contents),
    mode: modeBits(state.mode),
  };
};

const stagedSnapshot = async (
  contents: Buffer,
  mode: number,
  directory: string,
  opaqueFile: string
): Promise<PresentSnapshot> => {
  await writePrivateFile(path.join(directory, opaqueFile), contents);
  return {
    exists: true,
    file: opaqueFile,
    hash: hash(contents),
    mode: modeBits(mode),
  };
};

const applySnapshot = async (
  target: string,
  logicalPath: string,
  snapshot: Snapshot,
  sourceDirectory: string,
  expected: Snapshot,
  phaseName: string,
  options?: TransactionOptions,
  temporaryName?: string
): Promise<void> => {
  await assertSnapshot(target, logicalPath, expected, phaseName);
  if (!snapshot.exists) {
    try {
      await phase(options, { logicalPath, phase: "before-delete" });
      await fs.unlink(target);
      await fsyncDirectory(path.dirname(target));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw transactionError(
          phaseName,
          logicalPath,
          (error as Error).message,
          error
        );
      }
    }
    return;
  }
  const contents = await readStoredSnapshot(
    sourceDirectory,
    snapshot,
    logicalPath,
    phaseName
  );
  try {
    await atomicWrite(
      target,
      contents,
      snapshot.mode,
      options,
      logicalPath,
      temporaryName
    );
  } catch (error) {
    throw transactionError(
      phaseName,
      logicalPath,
      (error as Error).message,
      error
    );
  }
};

const inspectTransactionDirectory = async (
  directory: string,
  journal: TransactionJournal
): Promise<void> => {
  const allowedRoot = new Set([
    "journal.json",
    "journal.json.tmp",
    "before",
    "after",
  ]);
  const transactionReal = await fs.realpath(directory);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (!allowedRoot.has(entry.name)) {
      throw transactionError(
        "recover-validate",
        directory,
        `unknown transaction entry ${entry.name}`
      );
    }
    const entryPath = path.join(directory, entry.name);
    await (entry.name === "before" || entry.name === "after"
      ? assertRealDirectory(entryPath, transactionReal, "recover-validate")
      : assertRegularFile(entryPath, transactionReal, "recover-validate"));
  }
  for (const name of ["journal.json", "before", "after"]) {
    if (!entries.some((entry) => entry.name === name)) {
      throw transactionError(
        "recover-validate",
        path.join(directory, name),
        "required transaction entry is missing"
      );
    }
  }
  const expectedBefore = new Set<string>();
  const expectedAfter = new Set<string>();
  for (const mutation of [...journal.mutations, journal.manifest]) {
    if (mutation.before.exists) {
      expectedBefore.add(mutation.before.file);
    }
    if (mutation.after.exists) {
      expectedAfter.add(mutation.after.file);
    }
  }
  for (const [name, expected] of [
    ["before", expectedBefore],
    ["after", expectedAfter],
  ] as const) {
    const child = path.join(directory, name);
    const childReal = await assertRealDirectory(
      child,
      transactionReal,
      "recover-validate"
    );
    const payloads = await fs.readdir(child, { withFileTypes: true });
    for (const entry of payloads) {
      if (!expected.has(entry.name)) {
        throw transactionError(
          "recover-validate",
          child,
          `unknown transaction entry ${entry.name}`
        );
      }
      await assertRegularFile(
        path.join(child, entry.name),
        childReal,
        "recover-validate"
      );
    }
    for (const entry of expected) {
      if (!payloads.some((payload) => payload.name === entry)) {
        throw transactionError(
          "recover-validate",
          path.join(child, entry),
          "referenced transaction payload is missing"
        );
      }
    }
  }
};

type RecoveryDecision = "committed" | "rolled-back";

const assertRealDirectory = async (
  directory: string,
  parentReal: string,
  phaseName: string
): Promise<string> => {
  let state: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    state = await fs.lstat(directory);
  } catch (error) {
    throw transactionError(
      phaseName,
      directory,
      "required directory is missing or unreadable",
      error
    );
  }
  if (state.isSymbolicLink() || !state.isDirectory()) {
    throw transactionError(
      phaseName,
      directory,
      "expected a real directory, not a symlink or special file"
    );
  }
  const resolved = await fs.realpath(directory);
  if (!isPathInside(parentReal, resolved)) {
    throw transactionError(
      phaseName,
      directory,
      "directory escapes its transaction parent"
    );
  }
  return resolved;
};

const assertRegularFile = async (
  file: string,
  parentReal: string,
  phaseName: string
): Promise<void> => {
  let state: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    state = await fs.lstat(file);
  } catch (error) {
    throw transactionError(
      phaseName,
      file,
      "required file is missing or unreadable",
      error
    );
  }
  if (state.isSymbolicLink() || !state.isFile()) {
    throw transactionError(
      phaseName,
      file,
      "expected a regular non-symlink file"
    );
  }
  const resolved = await fs.realpath(file);
  if (!isPathInside(parentReal, resolved)) {
    throw transactionError(
      phaseName,
      file,
      "file escapes its transaction directory"
    );
  }
};

const readStoredSnapshot = async (
  directory: string,
  snapshot: Snapshot,
  logicalPath: string,
  phaseName: string
): Promise<Buffer> => {
  if (!snapshot.exists) {
    throw transactionError(
      phaseName,
      logicalPath,
      "cannot read an absent transaction payload"
    );
  }
  const file = path.join(directory, snapshot.file);
  const directoryReal = await assertRealDirectory(
    directory,
    await fs.realpath(path.dirname(directory)),
    phaseName
  );
  await assertRegularFile(file, directoryReal, phaseName);
  let contents: Buffer;
  try {
    contents = await fs.readFile(file);
  } catch (error) {
    throw transactionError(
      phaseName,
      logicalPath,
      `cannot read transaction payload ${snapshot.file}`,
      error
    );
  }
  if (hash(contents) !== snapshot.hash) {
    throw transactionError(
      phaseName,
      logicalPath,
      `transaction payload ${snapshot.file} does not match its hash`
    );
  }
  return contents;
};

const verifyStoredSnapshot = async (
  directory: string,
  snapshot: Snapshot,
  logicalPath: string,
  phaseName: string
): Promise<void> => {
  if (snapshot.exists) {
    await readStoredSnapshot(directory, snapshot, logicalPath, phaseName);
  }
};

const removeTemporary = async (target: string, name: string): Promise<void> => {
  const directory = path.dirname(target);
  try {
    await fs.unlink(path.join(directory, name));
    await fsyncDirectory(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
};

const inspectInterruptedPrepare = async (
  directory: string,
  transactionReal: string
): Promise<void> => {
  const allowed = new Set(["journal.json.tmp", "before", "after"]);
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!allowed.has(entry.name)) {
      throw transactionError(
        "recover-validate",
        directory,
        `unknown transaction entry ${entry.name}`
      );
    }
    const entryPath = path.join(directory, entry.name);
    if (entry.name === "before" || entry.name === "after") {
      const childReal = await assertRealDirectory(
        entryPath,
        transactionReal,
        "recover-validate"
      );
      for (const payload of await fs.readdir(entryPath, {
        withFileTypes: true,
      })) {
        if (!isOpaqueFile(payload.name)) {
          throw transactionError(
            "recover-validate",
            entryPath,
            `unknown transaction entry ${payload.name}`
          );
        }
        await assertRegularFile(
          path.join(entryPath, payload.name),
          childReal,
          "recover-validate"
        );
      }
    } else {
      await assertRegularFile(entryPath, transactionReal, "recover-validate");
    }
  }
};

const recoverOne = async (
  base: string,
  directory: string,
  options?: TransactionOptions
): Promise<RecoveryDecision> => {
  const id = path.basename(directory);
  if (!UUID_PATTERN.test(id)) {
    throw transactionError(
      "recover-validate",
      directory,
      "transaction directory name is not a UUID"
    );
  }
  const transactionRootReal = await fs.realpath(path.dirname(directory));
  const transactionReal = await assertRealDirectory(
    directory,
    transactionRootReal,
    "recover-validate"
  );
  const journalPath = path.join(directory, "journal.json");
  let journalState: Awaited<ReturnType<typeof fs.lstat>> | null;
  try {
    journalState = await fs.lstat(journalPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw transactionError(
        "recover-validate",
        journalPath,
        "cannot inspect transaction journal",
        error
      );
    }
    journalState = null;
  }
  if (journalState === null) {
    await inspectInterruptedPrepare(directory, transactionReal);
    await fs.rm(directory, { recursive: true });
    await fsyncDirectory(path.dirname(directory));
    return "rolled-back";
  }
  await assertRegularFile(journalPath, transactionReal, "recover-validate");
  const journalRaw = await fs.readFile(journalPath);
  let journalValue: unknown;
  try {
    journalValue = JSON.parse(journalRaw.toString()) as unknown;
  } catch (error) {
    throw transactionError(
      "validate",
      journalPath,
      `malformed JSON: ${(error as Error).message}`,
      error
    );
  }
  const journal = validateJournal(journalPath, journalValue, id);
  await inspectTransactionDirectory(directory, journal);
  await fs.rm(path.join(directory, "journal.json.tmp"), { force: true });
  const manifestTarget = await targetFromJournal(base, journal.manifest);
  await removeTemporary(manifestTarget, `.soubi-tmp-${journal.id}-manifest`);
  const manifestActual = await currentSnapshot(
    manifestTarget,
    journal.manifest.logicalPath
  );
  const manifestAfter = snapshotMatches(manifestActual, journal.manifest.after);
  const manifestBefore = snapshotMatches(
    manifestActual,
    journal.manifest.before
  );
  if (!manifestAfter && !manifestBefore) {
    throw transactionError(
      "recover",
      journal.manifest.logicalPath,
      "manifest matches neither the before nor after snapshot; transaction retained"
    );
  }

  const targets: string[] = [];
  const actual: Awaited<ReturnType<typeof currentSnapshot>>[] = [];
  for (const mutation of journal.mutations) {
    const target = await targetFromJournal(base, mutation);
    targets.push(target);
    const index = targets.length - 1;
    await removeTemporary(target, `.soubi-tmp-${journal.id}-${index}`);
    await removeTemporary(target, `.soubi-tmp-${journal.id}-rollback-${index}`);
    actual.push(await currentSnapshot(target, mutation.logicalPath));
  }
  if (manifestAfter) {
    const allAfter = journal.mutations.every((mutation, index) =>
      snapshotMatches(actual[index]!, mutation.after)
    );
    if (allAfter) {
      await phase(options, { phase: "recover-committed" });
      await fs.rm(directory, { recursive: true });
      await fsyncDirectory(path.dirname(directory));
      return "committed";
    }
    if (!manifestBefore) {
      const mismatch = journal.mutations.findIndex(
        (mutation, index) => !snapshotMatches(actual[index]!, mutation.after)
      );
      throw transactionError(
        "recover",
        journal.mutations[mismatch]!.logicalPath,
        "manifest is committed but destination does not match its after snapshot; transaction retained"
      );
    }
  }

  const decisions = journal.mutations.map((mutation, index) => {
    if (snapshotMatches(actual[index]!, mutation.before)) {
      return "before" as const;
    }
    if (snapshotMatches(actual[index]!, mutation.after)) {
      return "after" as const;
    }
    throw transactionError(
      "recover",
      mutation.logicalPath,
      "destination matches neither the before nor after snapshot; transaction retained"
    );
  });
  for (const [index, decision] of decisions.entries()) {
    if (decision === "after") {
      await verifyStoredSnapshot(
        path.join(directory, "before"),
        journal.mutations[index]!.before,
        journal.mutations[index]!.logicalPath,
        "recover-validate"
      );
    }
  }
  await phase(options, { phase: "recover-rollback" });
  for (const [index, decision] of decisions.entries()) {
    if (decision === "after") {
      await applySnapshot(
        targets[index]!,
        journal.mutations[index]!.logicalPath,
        journal.mutations[index]!.before,
        path.join(directory, "before"),
        journal.mutations[index]!.after,
        "recover-rollback",
        options,
        `.soubi-tmp-${journal.id}-rollback-${index}`
      );
    }
  }
  for (const [index, mutation] of journal.mutations.entries()) {
    await assertSnapshot(
      targets[index]!,
      mutation.logicalPath,
      mutation.before,
      "recover-verify"
    );
  }
  await assertSnapshot(
    manifestTarget,
    journal.manifest.logicalPath,
    journal.manifest.before,
    "recover-verify"
  );
  await fs.rm(directory, { recursive: true });
  await fsyncDirectory(path.dirname(directory));
  return "rolled-back";
};

export const recoverInstallTransactions = async (
  base: string,
  options?: TransactionOptions
): Promise<void> => {
  const root = await internalPath(base, TRANSACTIONS_NAME);
  let entries: Dirent[];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw transactionError(
      "recover-list",
      root,
      (error as Error).message,
      error
    );
  }
  const unknown = entries.filter((entry) => !entry.isDirectory());
  if (unknown.length > 0) {
    throw transactionError(
      "recover-validate",
      root,
      `unknown transaction entry ${unknown[0]!.name}`
    );
  }
  if (entries.length > 1) {
    throw transactionError(
      "recover-validate",
      root,
      "more than one unfinished transaction exists"
    );
  }
  const invalid = entries.find((entry) => !UUID_PATTERN.test(entry.name));
  if (invalid) {
    throw transactionError(
      "recover-validate",
      path.join(root, invalid.name),
      "transaction directory name is not a UUID"
    );
  }
  if (entries.length === 1) {
    await recoverOne(base, path.join(root, entries[0]!.name), options);
  }
};

export const withInstallLock = async <T>(
  base: string,
  action: () => Promise<T>,
  options?: TransactionOptions
): Promise<T> => {
  const lock = await acquireInstallLock(base);
  try {
    await recoverInstallTransactions(base, options);
    return await action();
  } finally {
    await releaseInstallLock(lock);
  }
};

const prepareJournal = async (
  base: string,
  operation: Operation,
  pluginId: string,
  mutations: TransactionMutation[],
  manifestContents: Buffer,
  manifestExpected: ExpectedFileState,
  transactionDirectory: string,
  options?: TransactionOptions
): Promise<TransactionJournal> => {
  const beforeDirectory = path.join(transactionDirectory, "before");
  const afterDirectory = path.join(transactionDirectory, "after");
  await fs.mkdir(beforeDirectory, { mode: PRIVATE_DIRECTORY_MODE });
  await fs.mkdir(afterDirectory, { mode: PRIVATE_DIRECTORY_MODE });
  await fs.chmod(beforeDirectory, PRIVATE_DIRECTORY_MODE);
  await fs.chmod(afterDirectory, PRIVATE_DIRECTORY_MODE);
  const journalMutations: JournalMutation[] = [];
  const seenTargets = new Set<string>();
  for (const [index, mutation] of mutations.entries()) {
    let logicalPath: string;
    try {
      logicalPath = validateRelativePath(
        mutation.logicalPath,
        `mutations.${index}.logicalPath`
      );
    } catch (error) {
      throw transactionError(
        "prepare",
        mutation.logicalPath,
        (error as Error).message,
        error
      );
    }
    if (
      mutation.after !== null &&
      (!Number.isInteger(mutation.after.mode) ||
        mutation.after.mode < 0 ||
        mutation.after.mode > 0o777)
    ) {
      throw transactionError(
        "prepare",
        logicalPath,
        "destination mode must contain only permission bits"
      );
    }
    await phase(options, {
      index,
      logicalPath,
      phase: "prepare-before",
    });
    const target = await canonicalizeTarget(
      base,
      mutation.absolutePath,
      logicalPath
    );
    const logicalTarget = await canonicalizeTarget(
      base,
      path.resolve(base, ...logicalPath.split("/")),
      logicalPath
    );
    if (logicalTarget !== target) {
      throw transactionError(
        "prepare",
        logicalPath,
        "logical path and absolute path resolve to different destinations"
      );
    }
    const targetPath = await relativeTarget(base, target, logicalPath);
    if (targetPath === INTERNAL_DIRECTORY || targetPath.startsWith(".soubi/")) {
      throw transactionError(
        "prepare",
        logicalPath,
        "destination resolves inside Soubi's reserved internal namespace"
      );
    }
    if (seenTargets.has(targetPath)) {
      throw transactionError(
        "prepare",
        mutation.logicalPath,
        "duplicate canonical destination"
      );
    }
    seenTargets.add(targetPath);
    const beforeFile = `b-${index}`;
    const afterFile = `a-${index}`;
    const before = await snapshotTo(
      target,
      logicalPath,
      beforeDirectory,
      beforeFile
    );
    if (!snapshotMetadataMatches(before, mutation.expected)) {
      throw transactionError(
        "preflight",
        logicalPath,
        `expected ${stateName(mutation.expected)}, found ${stateName(before)}`
      );
    }
    const after =
      mutation.after === null
        ? ({ exists: false } as const)
        : await stagedSnapshot(
            mutation.after.contents,
            mutation.after.mode,
            afterDirectory,
            afterFile
          );
    journalMutations.push({
      after,
      before,
      logicalPath,
      targetPath,
    });
  }
  const manifestLexical = await internalPath(base, MANIFEST_NAME);
  const manifestTarget = await canonicalizeTarget(
    base,
    manifestLexical,
    `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`
  );
  const manifestTargetPath = await relativeTarget(
    base,
    manifestTarget,
    `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`
  );
  if (seenTargets.has(manifestTargetPath)) {
    throw transactionError(
      "prepare",
      `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`,
      "manifest collides with a destination"
    );
  }
  const manifestBefore = await snapshotTo(
    manifestTarget,
    `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`,
    beforeDirectory,
    "b-manifest"
  );
  if (!snapshotMetadataMatches(manifestBefore, manifestExpected)) {
    throw transactionError(
      "preflight",
      `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`,
      `expected ${stateName(manifestExpected)}, found ${stateName(manifestBefore)}`
    );
  }
  const manifestAfter = await stagedSnapshot(
    manifestContents,
    MANIFEST_MODE,
    afterDirectory,
    "a-manifest"
  );
  await fsyncDirectory(beforeDirectory);
  await fsyncDirectory(afterDirectory);
  return {
    createdAt: new Date().toISOString(),
    id: path.basename(transactionDirectory),
    manifest: {
      after: manifestAfter,
      before: manifestBefore,
      logicalPath: `${INTERNAL_DIRECTORY}/${MANIFEST_NAME}`,
      targetPath: manifestTargetPath,
    },
    mutations: journalMutations,
    operation,
    pluginId,
    state: "prepared",
    version: 1,
  };
};

const updateJournalState = async (
  file: string,
  journal: TransactionJournal,
  state: JournalState,
  options?: TransactionOptions
): Promise<void> => {
  journal.state = state;
  await atomicJournalWrite(file, journal);
  await phase(options, { phase: `journal-${state}` });
};

export const runInstallTransaction = async (
  base: string,
  operation: Operation,
  pluginId: string,
  mutations: TransactionMutation[],
  manifestContents: Buffer,
  manifestExpected: ExpectedFileState,
  options?: TransactionOptions
): Promise<void> => {
  const root = await internalPath(base, TRANSACTIONS_NAME);
  await fs.mkdir(root, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  await fs.chmod(root, PRIVATE_DIRECTORY_MODE);
  await fsyncDirectory(path.dirname(root));
  if ((await fs.readdir(root)).length > 0) {
    throw transactionError(
      "prepare",
      root,
      "an unfinished transaction already exists"
    );
  }
  const id = randomUUID();
  const directory = path.join(root, id);
  await fs.mkdir(directory, { mode: PRIVATE_DIRECTORY_MODE });
  await fs.chmod(directory, PRIVATE_DIRECTORY_MODE);
  await fsyncDirectory(root);
  const journalPath = path.join(directory, "journal.json");
  let journal: TransactionJournal | undefined;
  try {
    journal = await prepareJournal(
      base,
      operation,
      pluginId,
      mutations,
      manifestContents,
      manifestExpected,
      directory,
      options
    );
    await atomicJournalWrite(journalPath, journal);
    await fsyncDirectory(directory);
    await phase(options, { phase: "journal-prepared" });
    await updateJournalState(journalPath, journal, "applying", options);
    const afterDirectory = path.join(directory, "after");
    for (const mutation of journal.mutations) {
      await verifyStoredSnapshot(
        afterDirectory,
        mutation.after,
        mutation.logicalPath,
        "apply-validate"
      );
    }
    await verifyStoredSnapshot(
      afterDirectory,
      journal.manifest.after,
      journal.manifest.logicalPath,
      "apply-validate"
    );
    for (const [index, mutation] of journal.mutations.entries()) {
      await phase(options, {
        index,
        logicalPath: mutation.logicalPath,
        phase: "before-mutation",
      });
      const target = await targetFromJournal(base, mutation);
      await applySnapshot(
        target,
        mutation.logicalPath,
        mutation.after,
        afterDirectory,
        mutation.before,
        "apply",
        options,
        `.soubi-tmp-${journal.id}-${index}`
      );
      await phase(options, {
        index,
        logicalPath: mutation.logicalPath,
        phase: "after-mutation",
      });
    }
    await phase(options, {
      logicalPath: journal.manifest.logicalPath,
      phase: "before-manifest",
    });
    const manifestTarget = await targetFromJournal(base, journal.manifest);
    await applySnapshot(
      manifestTarget,
      journal.manifest.logicalPath,
      journal.manifest.after,
      afterDirectory,
      journal.manifest.before,
      "manifest",
      options,
      `.soubi-tmp-${journal.id}-manifest`
    );
    await phase(options, {
      logicalPath: journal.manifest.logicalPath,
      phase: "after-manifest",
    });
    await updateJournalState(
      journalPath,
      journal,
      "manifest-committed",
      options
    );
    for (const mutation of journal.mutations) {
      await assertSnapshot(
        await targetFromJournal(base, mutation),
        mutation.logicalPath,
        mutation.after,
        "commit-verify"
      );
    }
    await assertSnapshot(
      manifestTarget,
      journal.manifest.logicalPath,
      journal.manifest.after,
      "commit-verify"
    );
    await phase(options, { phase: "before-cleanup" });
    await fs.rm(directory, { recursive: true });
    await fsyncDirectory(root);
    await phase(options, { phase: "after-cleanup" });
  } catch (error) {
    if (journal === undefined) {
      await fs.rm(directory, { force: true, recursive: true });
      throw error;
    }
    const manifestTarget = await targetFromJournal(base, journal.manifest);
    const manifestActual = await currentSnapshot(
      manifestTarget,
      journal.manifest.logicalPath
    );
    if (snapshotMatches(manifestActual, journal.manifest.before)) {
      try {
        await recoverOne(base, directory, options);
      } catch (rollbackError) {
        throw transactionError(
          "rollback",
          directory,
          `original error: ${(error as Error).message}; rollback error: ${(rollbackError as Error).message}`,
          rollbackError
        );
      }
    }
    throw error;
  }
};
