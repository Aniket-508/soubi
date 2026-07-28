/* eslint-disable @typescript-eslint/no-dynamic-delete, @typescript-eslint/no-non-null-assertion, complexity, import/consistent-type-specifier-style, no-await-in-loop, prefer-destructuring, sort-keys, unicorn/no-array-sort, unicorn/no-await-expression-member, unicorn/no-useless-undefined, unicorn/prefer-structured-clone */
import { promises as fs } from "node:fs";
import path from "node:path";

import type { HarnessId, OutputFile } from "./core/index.js";
import { normalizeArtifactPath } from "./core/paths.js";
import {
  findOtherArtifactOwners,
  findOtherJsonOwners,
  otherOwnedTargets,
  invalidInstallState,
  isExactManagedOutput,
  jsonHash,
  parseManagedBlock,
  removeManagedBlock,
  sha256,
  spliceManagedBlock,
  validateManifest,
} from "./install-ownership.js";
import type {
  InstalledTargetV2,
  LegacyTargetV1,
  ManifestV2,
  Origin,
  OwnedArtifact,
  OwnedJsonContainer,
  OwnedJsonValue,
  OwnedTargetV2,
} from "./install-ownership.js";
import {
  expectedFileState,
  runInstallTransaction,
  withInstallLock,
} from "./install-transaction.js";
import type {
  ExpectedFileState,
  TransactionMutation,
} from "./install-transaction.js";
import { resolveSafeDirectory, resolveSafePath } from "./path-safety.js";

const MANIFEST_REL = ".soubi/manifest.json";

const MERGEABLE: Record<string, string> = {
  ".amp/settings.json": "amp.mcpServers",
  ".cursor/mcp.json": "mcpServers",
  ".kiro/settings/mcp.json": "mcpServers",
  ".mastracode/mcp.json": "mcpServers",
  ".mcp.json": "mcpServers",
  "kilo.json": "mcp",
  "mcp.json": "mcpServers",
  "opencode.json": "mcp",
};

const normalize = normalizeArtifactPath;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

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
      { cause: error }
    );
  }
  if (!isRecord(parsed)) {
    throw invalidInstallState(file, "expected a JSON object");
  }
  return parsed;
};

const readFile = async (file: string): Promise<Buffer | null> => {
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

type ReadCurrent = (file: string) => Promise<Buffer | null>;

interface ReadManifestState {
  contents: Buffer | null;
  expected: ExpectedFileState;
  manifest: ManifestV2;
}

const readManifestState = async (base: string): Promise<ReadManifestState> => {
  const file = await resolveSafePath(base, MANIFEST_REL);
  const raw = await readFile(file);
  if (raw === null) {
    return {
      contents: null,
      expected: expectedFileState(null),
      manifest: { version: 2, plugins: {} },
    };
  }
  let mode: number;
  try {
    mode = (await fs.stat(file)).mode % 0o1000;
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

const readManifest = async (base: string): Promise<ManifestV2> =>
  (await readManifestState(base)).manifest;

const manifestBytes = (manifest: ManifestV2): Buffer =>
  Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);

const containerOf = (
  file: string,
  object: Record<string, unknown>,
  name: string
): Record<string, unknown> => {
  const value = object[name];
  if (value === undefined) {
    return {};
  }
  if (!isRecord(value)) {
    throw invalidInstallState(file, `expected ${name} to be a JSON object`);
  }
  return value;
};

const setContainer = (
  object: Record<string, unknown>,
  name: string,
  value: Record<string, unknown>
): void => {
  if (Object.keys(value).length === 0) {
    delete object[name];
  } else {
    object[name] = value;
  }
};

const cloneObject = (value: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

const targetFor = (
  targets: InstalledTargetV2[],
  harness: HarnessId
): InstalledTargetV2 | undefined =>
  targets.find((target) => target.harness === harness);

const ownedJsonFor = (
  target: OwnedTargetV2 | undefined,
  file: string,
  container: string
): OwnedJsonContainer | undefined =>
  target?.json.find(
    (entry) => entry.file === file && entry.container === container
  );

const artifactFor = (
  target: OwnedTargetV2 | undefined,
  rel: string
): OwnedArtifact | undefined =>
  target?.artifacts.find((artifact) => artifact.path === rel);

const sameHashOwners = <T extends { origin: Origin }>(
  owners: T[],
  hashes: string[],
  where: string
): T | undefined => {
  if (owners.length === 0) {
    return undefined;
  }
  const expected = hashes[0];
  if (
    hashes.some((hash) => hash !== expected) ||
    owners.some((owner) => owner.origin !== owners[0]!.origin)
  ) {
    throw new Error(`inconsistent shared ownership at ${where}`);
  }
  return owners[0];
};

const isManagedDestination = (contents: string, pluginId: string): boolean =>
  isExactManagedOutput(contents, pluginId);

const ensureTargetPaths = async (
  base: string,
  target: { dir: string },
  paths: string[]
): Promise<void> => {
  await resolveSafeDirectory(base, target.dir);
  await Promise.all(
    paths.map((rel) => resolveSafePath(target.dir, normalize(rel)))
  );
};

const validateStoredTarget = async (
  base: string,
  target: InstalledTargetV2
): Promise<void> => {
  const paths =
    target.format === "legacy-v1"
      ? [...target.files, ...target.json.map((entry) => entry.file)]
      : [
          ...target.artifacts.map((entry) => entry.path),
          ...target.json.map((entry) => entry.file),
        ];
  await ensureTargetPaths(base, target, paths);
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

interface Write {
  file: string;
  contents: string | Buffer;
  mode?: 0o644 | 0o755;
}
interface TargetPlan {
  target: OwnedTargetV2;
  summary: InstallSummary;
  writes: Write[];
  deletes: string[];
}

interface BatchClaims {
  artifacts: Map<string, Set<number>>;
  files: Map<string, Set<number>>;
  jsonTopLevel: Map<string, Set<number>>;
  jsonValues: Map<string, Set<number>>;
}

interface BatchContext {
  claims: BatchClaims;
  targetIndex: number;
}

const claimKey = (...parts: string[]): string => parts.join("\0");

const claimedByAnother = (
  claims: Map<string, Set<number>>,
  key: string,
  targetIndex: number
): boolean => {
  const owners = claims.get(key);
  return (
    owners !== undefined && [...owners].some((owner) => owner !== targetIndex)
  );
};

const issue = (
  issues: string[],
  target: InstallTargetInput,
  rel: string,
  detail: string
): void => {
  issues.push(`${target.harness}: ${path.join(target.dir, rel)}: ${detail}`);
};

/** A legacy target is safe to promote only when the requested output proves every old claim unchanged. */
const verifyLegacyMigration = async (
  target: InstallTargetInput,
  prior: LegacyTargetV1,
  pluginId: string,
  issues: string[],
  readCurrent: ReadCurrent = readFile
): Promise<void> => {
  if (path.resolve(prior.dir) !== path.resolve(target.dir)) {
    issue(
      issues,
      target,
      ".",
      "legacy target directory differs; reinstall unchanged output before migrating"
    );
    return;
  }
  const emitted = new Map(
    target.files.map((file) => [normalize(file.path), file])
  );
  for (const rel of prior.files) {
    const file = emitted.get(rel);
    const full = await resolveSafePath(target.dir, rel);
    const current = await readCurrent(full);
    if (!file || !current || !current.equals(Buffer.from(file.contents))) {
      issue(
        issues,
        target,
        rel,
        "legacy target is stale; reinstall unchanged output before migrating"
      );
    }
  }
  for (const oldJson of prior.json) {
    const emittedFile = emitted.get(oldJson.file);
    if (!emittedFile) {
      issue(
        issues,
        target,
        oldJson.file,
        "legacy target is stale; reinstall unchanged output before migrating"
      );
      continue;
    }
    const full = await resolveSafePath(target.dir, oldJson.file);
    const current = await readCurrent(full);
    if (!current) {
      issue(
        issues,
        target,
        oldJson.file,
        "legacy target is stale; reinstall unchanged output before migrating"
      );
      continue;
    }
    const desired = parseJsonObject(full, emittedFile.contents);
    const actual = parseJsonObject(full, current);
    const desiredContainer = containerOf(full, desired, oldJson.container);
    const actualContainer = containerOf(full, actual, oldJson.container);
    for (const key of oldJson.keys) {
      if (
        !(key in desiredContainer) ||
        !(key in actualContainer) ||
        jsonHash(desiredContainer[key]) !== jsonHash(actualContainer[key])
      ) {
        issue(
          issues,
          target,
          oldJson.file,
          "legacy target is stale; reinstall unchanged output before migrating"
        );
      }
    }
  }
  // Use the argument so malformed marker output is still diagnosed on migration paths.
  void pluginId;
};

const makeValue = (
  key: string,
  value: unknown,
  origin: Origin
): OwnedJsonValue => ({ key, origin, valueHash: jsonHash(value) });

const planJson = async (
  manifest: ManifestV2,
  pluginId: string,
  input: InstallTargetInput,
  prior: OwnedTargetV2 | undefined,
  rel: string,
  container: string,
  emitted: OutputFile,
  issues: string[],
  readCurrent: ReadCurrent
): Promise<{
  ownership: OwnedJsonContainer;
  write?: Write;
  removed: number;
}> => {
  const full = await resolveSafePath(input.dir, rel);
  const raw = await readCurrent(full);
  const target = raw === null ? {} : parseJsonObject(full, raw);
  const original = cloneObject(target);
  const ours = parseJsonObject(full, emitted.contents);
  const desiredContainer = containerOf(full, ours, container);
  const currentContainer = containerOf(full, target, container);
  const old = ownedJsonFor(prior, rel, container);
  const otherFileOwner = otherOwnedTargets(manifest, pluginId, input.dir)
    .flatMap((owned) => owned.json)
    .find((owned) => owned.file === rel);
  const fileOrigin: Origin =
    old?.fileOrigin ??
    (raw === null ? "plugin" : (otherFileOwner?.fileOrigin ?? "preexisting"));
  const values: OwnedJsonValue[] = [];
  const topLevel: OwnedJsonValue[] = [];
  let removed = 0;

  for (const [key, desired] of Object.entries(desiredContainer)) {
    const current = currentContainer[key];
    const oldValue = old?.values.find((value) => value.key === key);
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      rel,
      container,
      key
    );
    const other = sameHashOwners(
      others,
      others.map((value) => value.valueHash),
      full
    );
    if (oldValue) {
      if (current === undefined || jsonHash(current) !== oldValue.valueHash) {
        issue(issues, input, rel, `JSON key ${key} was modified`);
      }
      if (other && other.valueHash !== oldValue.valueHash) {
        issue(
          issues,
          input,
          rel,
          `JSON key ${key} has inconsistent shared owners`
        );
      }
      if (!other && jsonHash(desired) !== oldValue.valueHash) {
        currentContainer[key] = desired;
      }
      if (other && jsonHash(desired) !== oldValue.valueHash) {
        issue(
          issues,
          input,
          rel,
          `JSON key ${key} conflicts with another plugin`
        );
      }
      values.push(makeValue(key, desired, oldValue.origin));
    } else if (other) {
      if (
        current === undefined ||
        jsonHash(current) !== jsonHash(desired) ||
        other.valueHash !== jsonHash(desired)
      ) {
        issue(
          issues,
          input,
          rel,
          `JSON key ${key} conflicts with another plugin`
        );
      }
      values.push(makeValue(key, desired, other.origin));
    } else if (current === undefined) {
      currentContainer[key] = desired;
      values.push(makeValue(key, desired, "plugin"));
    } else if (jsonHash(current) === jsonHash(desired)) {
      values.push(makeValue(key, desired, "preexisting"));
    } else {
      issue(
        issues,
        input,
        rel,
        `JSON key ${key} conflicts with existing content`
      );
    }
  }
  for (const oldValue of old?.values ?? []) {
    if (oldValue.key in desiredContainer) {
      continue;
    }
    const current = currentContainer[oldValue.key];
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      rel,
      container,
      oldValue.key
    );
    const other = sameHashOwners(
      others,
      others.map((value) => value.valueHash),
      full
    );
    if (
      current !== undefined &&
      jsonHash(current) === oldValue.valueHash &&
      oldValue.origin === "plugin" &&
      !other
    ) {
      delete currentContainer[oldValue.key];
      removed += 1;
    }
  }
  setContainer(target, container, currentContainer);

  for (const [key, desired] of Object.entries(ours)) {
    if (key === container) {
      continue;
    }
    const current = target[key];
    const oldValue = old?.topLevel.find((value) => value.key === key);
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      rel,
      container,
      key,
      true
    );
    const other = sameHashOwners(
      others,
      others.map((value) => value.valueHash),
      full
    );
    if (oldValue) {
      if (current === undefined || jsonHash(current) !== oldValue.valueHash) {
        issue(issues, input, rel, `JSON property ${key} was modified`);
      }
      if (
        other &&
        (other.valueHash !== oldValue.valueHash ||
          jsonHash(desired) !== oldValue.valueHash)
      ) {
        issue(
          issues,
          input,
          rel,
          `JSON property ${key} conflicts with another plugin`
        );
      }
      if (!other && jsonHash(desired) !== oldValue.valueHash) {
        target[key] = desired;
      }
      topLevel.push(makeValue(key, desired, oldValue.origin));
    } else if (other) {
      if (
        current === undefined ||
        jsonHash(current) !== jsonHash(desired) ||
        other.valueHash !== jsonHash(desired)
      ) {
        issue(
          issues,
          input,
          rel,
          `JSON property ${key} conflicts with another plugin`
        );
      }
      topLevel.push(makeValue(key, desired, other.origin));
    } else if (current === undefined) {
      target[key] = desired;
      topLevel.push(makeValue(key, desired, "plugin"));
    } else if (jsonHash(current) === jsonHash(desired)) {
      topLevel.push(makeValue(key, desired, "preexisting"));
    }
    // A different pre-existing top-level property is advisory and deliberately unclaimed.
  }
  for (const oldValue of old?.topLevel ?? []) {
    if (oldValue.key in ours && oldValue.key !== container) {
      continue;
    }
    const current = target[oldValue.key];
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      rel,
      container,
      oldValue.key,
      true
    );
    const other = sameHashOwners(
      others,
      others.map((value) => value.valueHash),
      full
    );
    if (
      current !== undefined &&
      jsonHash(current) === oldValue.valueHash &&
      oldValue.origin === "plugin" &&
      !other
    ) {
      delete target[oldValue.key];
      removed += 1;
    }
  }
  const changed = JSON.stringify(target) !== JSON.stringify(original);
  return {
    ownership: { container, file: rel, fileOrigin, topLevel, values },
    removed,
    write: changed
      ? { file: full, contents: `${JSON.stringify(target, null, 2)}\n` }
      : undefined,
  };
};

/** Remove stale JSON claims only when their exact plugin-origin bytes remain unshared. */
const planStaleJson = async (
  manifest: ManifestV2,
  pluginId: string,
  input: InstallTargetInput,
  ownership: OwnedJsonContainer,
  readCurrent: ReadCurrent,
  batch?: BatchContext
): Promise<{ delete?: string; removed: number; write?: Write }> => {
  const full = await resolveSafePath(input.dir, ownership.file);
  const raw = await readCurrent(full);
  if (raw === null) {
    return { removed: 0 };
  }
  if (
    batch &&
    claimedByAnother(batch.claims.artifacts, full, batch.targetIndex)
  ) {
    return { removed: 0 };
  }
  const object = parseJsonObject(full, raw);
  const container = containerOf(full, object, ownership.container);
  let removed = 0;
  let changed = false;
  for (const value of ownership.values) {
    if (
      batch &&
      claimedByAnother(
        batch.claims.jsonValues,
        claimKey(full, ownership.container, value.key),
        batch.targetIndex
      )
    ) {
      continue;
    }
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      ownership.file,
      ownership.container,
      value.key
    );
    sameHashOwners(
      others,
      others.map((owner) => owner.valueHash),
      full
    );
    if (
      value.origin === "plugin" &&
      others.length === 0 &&
      container[value.key] !== undefined &&
      jsonHash(container[value.key]) === value.valueHash
    ) {
      delete container[value.key];
      changed = true;
      removed += 1;
    }
  }
  setContainer(object, ownership.container, container);
  for (const value of ownership.topLevel) {
    if (
      batch &&
      claimedByAnother(
        batch.claims.jsonTopLevel,
        claimKey(full, value.key),
        batch.targetIndex
      )
    ) {
      continue;
    }
    const others = findOtherJsonOwners(
      manifest,
      pluginId,
      input.dir,
      ownership.file,
      ownership.container,
      value.key,
      true
    );
    sameHashOwners(
      others,
      others.map((owner) => owner.valueHash),
      full
    );
    if (
      value.origin === "plugin" &&
      others.length === 0 &&
      object[value.key] !== undefined &&
      jsonHash(object[value.key]) === value.valueHash
    ) {
      delete object[value.key];
      changed = true;
      removed += 1;
    }
  }
  if (!changed) {
    return { removed };
  }
  if (ownership.fileOrigin === "plugin" && Object.keys(object).length === 0) {
    return { delete: full, removed };
  }
  return {
    removed,
    write: { contents: `${JSON.stringify(object, null, 2)}\n`, file: full },
  };
};

const planTarget = async (
  base: string,
  manifest: ManifestV2,
  pluginId: string,
  input: InstallTargetInput,
  priorTarget: InstalledTargetV2 | undefined,
  issues: string[],
  readCurrent: ReadCurrent = readFile,
  batch?: BatchContext
): Promise<TargetPlan> => {
  await ensureTargetPaths(
    base,
    input,
    input.files.map((file) => file.path)
  );
  if (priorTarget) {
    await validateStoredTarget(base, priorTarget);
  }
  if (priorTarget?.format === "legacy-v1") {
    await verifyLegacyMigration(
      input,
      priorTarget,
      pluginId,
      issues,
      readCurrent
    );
  }
  const prior = priorTarget?.format === "owned-v2" ? priorTarget : undefined;
  const summary: InstallSummary = {
    dir: input.dir,
    displayName: input.displayName,
    harness: input.harness,
    merged: 0,
    removed: 0,
    written: 0,
  };
  const artifacts: OwnedArtifact[] = [];
  const json: OwnedJsonContainer[] = [];
  const writes: Write[] = [];
  const deletes: string[] = [];
  const emittedPaths = new Set(input.files.map((file) => normalize(file.path)));

  for (const file of input.files) {
    const rel = normalize(file.path);
    const container = MERGEABLE[rel];
    if (container) {
      const planned = await planJson(
        manifest,
        pluginId,
        input,
        prior,
        rel,
        container,
        file,
        issues,
        readCurrent
      );
      json.push(planned.ownership);
      if (planned.write) {
        writes.push(planned.write);
      }
      summary.merged += 1;
      summary.removed += planned.removed;
      continue;
    }
    const full = await resolveSafePath(input.dir, rel);
    const raw = await readCurrent(full);
    const desired = Buffer.from(file.contents);
    const old = artifactFor(prior, rel);
    const managedContents =
      typeof file.contents === "string" ? file.contents : undefined;
    const managed =
      managedContents !== undefined &&
      isManagedDestination(managedContents, pluginId);
    if (managed) {
      const managedOwners = findOtherArtifactOwners(
        manifest,
        pluginId,
        input.dir,
        rel
      );
      if (managedOwners.some((owner) => owner.kind !== "managed-block")) {
        issue(
          issues,
          input,
          rel,
          "managed block conflicts with plain-file owner"
        );
      }
      const managedFileOrigins = managedOwners
        .filter(
          (owner): owner is Extract<OwnedArtifact, { kind: "managed-block" }> =>
            owner.kind === "managed-block"
        )
        .map((owner) => owner.fileOrigin);
      if (new Set(managedFileOrigins).size > 1) {
        issue(
          issues,
          input,
          rel,
          "managed blocks have inconsistent shared origins"
        );
      }
      if (
        old?.kind === "managed-block" &&
        managedFileOrigins.some((origin) => origin !== old.fileOrigin)
      ) {
        issue(
          issues,
          input,
          rel,
          "managed blocks have inconsistent shared origins"
        );
      }
      let parsed: ReturnType<typeof parseManagedBlock> = null;
      try {
        parsed =
          raw === null ? null : parseManagedBlock(raw.toString(), pluginId);
      } catch (error) {
        issue(issues, input, rel, (error as Error).message);
        continue;
      }
      if (old?.kind === "managed-block") {
        if (!parsed || sha256(parsed.block) !== old.blockHash) {
          issue(issues, input, rel, "managed block was modified");
        }
        const replaced = spliceManagedBlock(
          raw?.toString() ?? "",
          pluginId,
          managedContents!
        );
        if (raw?.toString() !== replaced.contents) {
          writes.push({ file: full, contents: replaced.contents });
        }
        artifacts.push({
          blockHash: sha256(managedContents!),
          fileOrigin: old.fileOrigin,
          insertedLeadingNewline: old.insertedLeadingNewline,
          kind: "managed-block",
          origin: old.origin,
          path: rel,
        });
      } else {
        const desiredBlockHash = sha256(managedContents!);
        const sharedManagedOwner = managedOwners.find(
          (owner): owner is Extract<OwnedArtifact, { kind: "managed-block" }> =>
            owner.kind === "managed-block" &&
            owner.blockHash === desiredBlockHash
        );
        if (parsed && sha256(parsed.block) !== desiredBlockHash) {
          issue(
            issues,
            input,
            rel,
            "unowned managed block conflicts with emitted content"
          );
          continue;
        }
        const replaced = spliceManagedBlock(
          raw?.toString() ?? "",
          pluginId,
          managedContents!
        );
        if (raw?.toString() !== replaced.contents) {
          writes.push({ file: full, contents: replaced.contents });
        }
        artifacts.push({
          blockHash: sha256(managedContents!),
          fileOrigin:
            managedFileOrigins[0] ?? (raw === null ? "plugin" : "preexisting"),
          insertedLeadingNewline:
            sharedManagedOwner?.insertedLeadingNewline ??
            replaced.insertedLeadingNewline,
          kind: "managed-block",
          origin:
            sharedManagedOwner?.origin ?? (parsed ? "preexisting" : "plugin"),
          path: rel,
        });
      }
      summary.written += 1;
      continue;
    }
    const allOthers = findOtherArtifactOwners(
      manifest,
      pluginId,
      input.dir,
      rel
    );
    if (allOthers.some((owner) => owner.kind !== "file")) {
      issue(
        issues,
        input,
        rel,
        "plain file conflicts with managed-block owner"
      );
    }
    const others = allOthers.filter(
      (owner): owner is Extract<OwnedArtifact, { kind: "file" }> =>
        owner.kind === "file"
    );
    const other = sameHashOwners(
      others,
      others.map((owner) => owner.contentHash),
      full
    );
    if (others.some((owner) => owner.executable !== Boolean(file.executable))) {
      issue(
        issues,
        input,
        rel,
        "executable mode conflicts with another plugin"
      );
    }
    if (old?.kind === "file") {
      if (raw === null || sha256(raw) !== old.contentHash) {
        issue(issues, input, rel, "file was modified");
      }
      if (
        other &&
        other.kind === "file" &&
        other.contentHash !== old.contentHash
      ) {
        issue(issues, input, rel, "file has inconsistent shared owners");
      }
      if (
        other &&
        other.kind === "file" &&
        other.contentHash !== sha256(desired)
      ) {
        issue(issues, input, rel, "file conflicts with another plugin");
      }
      if (!other && sha256(desired) !== old.contentHash) {
        writes.push({
          file: full,
          contents: file.contents,
          ...(old.origin === "plugin"
            ? { mode: file.executable ? 0o755 : 0o644 }
            : {}),
        });
      }
      if (
        !other &&
        old.origin === "plugin" &&
        sha256(desired) === old.contentHash &&
        old.executable !== Boolean(file.executable)
      ) {
        writes.push({
          contents: file.contents,
          file: full,
          mode: file.executable ? 0o755 : 0o644,
        });
      }
      artifacts.push({
        contentHash: sha256(desired),
        executable: Boolean(file.executable),
        kind: "file",
        origin: old.origin,
        path: rel,
      });
    } else if (other) {
      const hash = other.contentHash;
      if (raw === null || hash !== sha256(desired)) {
        issue(issues, input, rel, "file conflicts with another plugin");
      }
      artifacts.push({
        contentHash: sha256(desired),
        executable: Boolean(file.executable),
        kind: "file",
        origin: other.origin,
        path: rel,
      });
    } else if (raw === null) {
      writes.push({
        contents: file.contents,
        file: full,
        mode: file.executable ? 0o755 : 0o644,
      });
      artifacts.push({
        contentHash: sha256(desired),
        executable: Boolean(file.executable),
        kind: "file",
        origin: "plugin",
        path: rel,
      });
    } else if (sha256(raw) === sha256(desired)) {
      artifacts.push({
        contentHash: sha256(desired),
        executable: Boolean(file.executable),
        kind: "file",
        origin: "preexisting",
        path: rel,
      });
    } else {
      issue(issues, input, rel, "file conflicts with existing content");
    }
    summary.written += 1;
  }
  for (const oldJson of prior?.json ?? []) {
    if (emittedPaths.has(oldJson.file)) {
      continue;
    }
    const stale = await planStaleJson(
      manifest,
      pluginId,
      input,
      oldJson,
      readCurrent,
      batch
    );
    if (stale.write) {
      writes.push(stale.write);
    }
    if (stale.delete) {
      deletes.push(stale.delete);
    }
    summary.removed += stale.removed;
  }
  for (const old of prior?.artifacts ?? []) {
    if (emittedPaths.has(old.path)) {
      continue;
    }
    const full = await resolveSafePath(input.dir, old.path);
    if (
      batch &&
      claimedByAnother(batch.claims.files, full, batch.targetIndex)
    ) {
      continue;
    }
    const raw = await readCurrent(full);
    const others = findOtherArtifactOwners(
      manifest,
      pluginId,
      input.dir,
      old.path
    );
    if (
      old.kind === "file" &&
      raw &&
      sha256(raw) === old.contentHash &&
      old.origin === "plugin" &&
      others.length === 0
    ) {
      deletes.push(full);
      summary.removed += 1;
    }
    if (old.kind === "managed-block" && raw) {
      const parsed = parseManagedBlock(raw.toString(), pluginId);
      const sharedBlock = others.some(
        (owner) =>
          owner.kind === "managed-block" && owner.blockHash === old.blockHash
      );
      if (
        parsed &&
        sha256(parsed.block) === old.blockHash &&
        old.origin === "plugin" &&
        !sharedBlock
      ) {
        const next = removeManagedBlock(
          raw.toString(),
          pluginId,
          old.insertedLeadingNewline
        );
        if (next === "" && old.fileOrigin === "plugin" && others.length === 0) {
          deletes.push(full);
        } else if (next !== null) {
          writes.push({ file: full, contents: next });
        }
        summary.removed += 1;
      }
    }
  }
  return {
    deletes,
    summary,
    target: {
      artifacts,
      dir: input.dir,
      format: "owned-v2",
      harness: input.harness,
      json,
    },
    writes,
  };
};

type BatchIntent =
  | {
      contents: Buffer;
      executable: boolean;
      full: string;
      kind: "file";
      targetIndex: number;
    }
  | {
      blockHash: string;
      full: string;
      kind: "managed-block";
      targetIndex: number;
    }
  | {
      container: string;
      full: string;
      kind: "json";
      object: Record<string, unknown>;
      targetIndex: number;
    };

const addClaim = (
  claims: Map<string, Set<number>>,
  key: string,
  targetIndex: number
): void => {
  const owners = claims.get(key) ?? new Set<number>();
  owners.add(targetIndex);
  claims.set(key, owners);
};

const validateBatch = async (
  base: string,
  pluginId: string,
  targets: InstallTargetInput[],
  siblingTargets: OwnedTargetV2[]
): Promise<BatchClaims> => {
  const claims: BatchClaims = {
    artifacts: new Map(),
    files: new Map(),
    jsonTopLevel: new Map(),
    jsonValues: new Map(),
  };
  const grouped = new Map<string, BatchIntent[]>();
  const issues: string[] = [];
  const harnesses = new Set<HarnessId>();

  for (const [targetIndex, target] of targets.entries()) {
    if (harnesses.has(target.harness)) {
      issue(issues, target, ".", "harness is selected more than once");
    }
    harnesses.add(target.harness);
    await resolveSafeDirectory(base, target.dir);
    const targetFiles = new Set<string>();
    for (const file of target.files) {
      const rel = normalize(file.path);
      const full = await resolveSafePath(target.dir, rel);
      if (targetFiles.has(full)) {
        issue(issues, target, rel, "artifact destination is duplicated");
      }
      targetFiles.add(full);
      addClaim(claims.files, full, targetIndex);
      const container = MERGEABLE[rel];
      let intent: BatchIntent;
      if (
        typeof file.contents === "string" &&
        isManagedDestination(file.contents, pluginId)
      ) {
        addClaim(claims.artifacts, full, targetIndex);
        intent = {
          blockHash: sha256(file.contents),
          full,
          kind: "managed-block",
          targetIndex,
        };
      } else if (container) {
        const object = parseJsonObject(full, file.contents);
        const values = containerOf(full, object, container);
        for (const key of Object.keys(values)) {
          addClaim(
            claims.jsonValues,
            claimKey(full, container, key),
            targetIndex
          );
        }
        for (const key of Object.keys(object)) {
          if (key !== container) {
            addClaim(claims.jsonTopLevel, claimKey(full, key), targetIndex);
          }
        }
        intent = {
          container,
          full,
          kind: "json",
          object,
          targetIndex,
        };
      } else {
        addClaim(claims.artifacts, full, targetIndex);
        intent = {
          contents: Buffer.from(file.contents),
          executable: Boolean(file.executable),
          full,
          kind: "file",
          targetIndex,
        };
      }
      const intents = grouped.get(full) ?? [];
      intents.push(intent);
      grouped.set(full, intents);
    }
  }

  for (const [full, intents] of grouped) {
    if (intents.length < 2) {
      continue;
    }
    const kinds = new Set(intents.map((intent) => intent.kind));
    if (kinds.size !== 1) {
      for (const intent of intents) {
        issue(
          issues,
          targets[intent.targetIndex]!,
          path.relative(targets[intent.targetIndex]!.dir, full),
          "batch destination has incompatible output kinds"
        );
      }
      continue;
    }
    const first = intents[0]!;
    if (first.kind === "file") {
      for (const intent of intents.slice(1)) {
        if (
          intent.kind !== "file" ||
          !intent.contents.equals(first.contents) ||
          intent.executable !== first.executable
        ) {
          issue(
            issues,
            targets[intent.targetIndex]!,
            path.relative(targets[intent.targetIndex]!.dir, full),
            "batch destination has differing bytes or executable intent"
          );
        }
      }
      continue;
    }
    if (first.kind === "managed-block") {
      for (const intent of intents.slice(1)) {
        if (
          intent.kind !== "managed-block" ||
          intent.blockHash !== first.blockHash
        ) {
          issue(
            issues,
            targets[intent.targetIndex]!,
            path.relative(targets[intent.targetIndex]!.dir, full),
            "batch destination has divergent managed blocks for this plugin"
          );
        }
      }
      continue;
    }
    const values = new Map<string, string>();
    const topLevel = new Map<string, string>();
    for (const intent of intents) {
      if (intent.kind !== "json" || intent.container !== first.container) {
        issue(
          issues,
          targets[intent.targetIndex]!,
          path.relative(targets[intent.targetIndex]!.dir, full),
          "batch destination has incompatible JSON containers"
        );
        continue;
      }
      for (const [key, value] of Object.entries(
        containerOf(full, intent.object, intent.container)
      )) {
        const hash = jsonHash(value);
        const previous = values.get(key);
        if (previous !== undefined && previous !== hash) {
          issue(
            issues,
            targets[intent.targetIndex]!,
            path.relative(targets[intent.targetIndex]!.dir, full),
            `batch destination has differing JSON value ${key}`
          );
        }
        values.set(key, hash);
      }
      for (const [key, value] of Object.entries(intent.object)) {
        if (key === intent.container) {
          continue;
        }
        const hash = jsonHash(value);
        const previous = topLevel.get(key);
        if (previous !== undefined && previous !== hash) {
          issue(
            issues,
            targets[intent.targetIndex]!,
            path.relative(targets[intent.targetIndex]!.dir, full),
            `batch destination has differing JSON property ${key}`
          );
        }
        topLevel.set(key, hash);
      }
    }
  }

  const siblingArtifacts = new Map<string, OwnedArtifact[]>();
  const siblingJson = new Map<string, OwnedJsonContainer[]>();
  for (const sibling of siblingTargets) {
    for (const artifact of sibling.artifacts) {
      const full = await resolveSafePath(sibling.dir, artifact.path);
      const owners = siblingArtifacts.get(full) ?? [];
      owners.push(artifact);
      siblingArtifacts.set(full, owners);
    }
    for (const ownership of sibling.json) {
      const full = await resolveSafePath(sibling.dir, ownership.file);
      const owners = siblingJson.get(full) ?? [];
      owners.push(ownership);
      siblingJson.set(full, owners);
    }
  }
  for (const [full, intents] of grouped) {
    const artifactOwners = siblingArtifacts.get(full) ?? [];
    const jsonOwners = siblingJson.get(full) ?? [];
    for (const intent of intents) {
      const target = targets[intent.targetIndex]!;
      const rel = path.relative(target.dir, full);
      if (intent.kind === "file") {
        if (
          jsonOwners.length > 0 ||
          artifactOwners.some(
            (owner) =>
              owner.kind !== "file" ||
              owner.contentHash !== sha256(intent.contents) ||
              owner.executable !== intent.executable
          )
        ) {
          issue(
            issues,
            target,
            rel,
            "output conflicts with an unselected sibling harness"
          );
        }
        continue;
      }
      if (intent.kind === "managed-block") {
        if (
          jsonOwners.length > 0 ||
          artifactOwners.some(
            (owner) =>
              owner.kind !== "managed-block" ||
              owner.blockHash !== intent.blockHash
          )
        ) {
          issue(
            issues,
            target,
            rel,
            "managed block conflicts with an unselected sibling harness"
          );
        }
        continue;
      }
      if (artifactOwners.length > 0) {
        issue(
          issues,
          target,
          rel,
          "JSON output conflicts with an unselected sibling harness"
        );
        continue;
      }
      for (const owner of jsonOwners) {
        if (owner.container !== intent.container) {
          issue(
            issues,
            target,
            rel,
            "JSON container conflicts with an unselected sibling harness"
          );
          continue;
        }
        const desired = containerOf(full, intent.object, intent.container);
        for (const value of owner.values) {
          if (
            desired[value.key] !== undefined &&
            jsonHash(desired[value.key]) !== value.valueHash
          ) {
            issue(
              issues,
              target,
              rel,
              `JSON value ${value.key} conflicts with an unselected sibling harness`
            );
          }
        }
        for (const value of owner.topLevel) {
          if (
            intent.object[value.key] !== undefined &&
            jsonHash(intent.object[value.key]) !== value.valueHash
          ) {
            issue(
              issues,
              target,
              rel,
              `JSON property ${value.key} conflicts with an unselected sibling harness`
            );
          }
        }
      }
    }
  }
  if (issues.length > 0) {
    throw new Error(`install conflicts:\n${issues.sort().join("\n")}`);
  }
  return claims;
};

interface ClaimedOwnership {
  artifacts: Set<string>;
  files: Set<string>;
  jsonTopLevel: Set<string>;
  jsonValues: Set<string>;
}

const emptyClaimedOwnership = (): ClaimedOwnership => ({
  artifacts: new Set(),
  files: new Set(),
  jsonTopLevel: new Set(),
  jsonValues: new Set(),
});

const addTargetOwnership = async (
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

const maskPriorOwnership = async (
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

const createVirtualFiles = (): {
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
      const contents = await readFile(file);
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

const applyPlanVirtually = async (
  plan: { deletes: string[]; writes: Write[] },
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

const virtualMutations = (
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

const planningManifestFor = (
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

const addPlanningOwner = (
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

const installPluginUnlocked = async (
  base: string,
  pluginId: string,
  targets: InstallTargetInput[]
): Promise<InstallSummary[]> => {
  const manifestState = await readManifestState(base);
  const { manifest } = manifestState;
  const prior = manifest.plugins[pluginId]?.targets ?? [];
  await Promise.all(prior.map((target) => validateStoredTarget(base, target)));
  const selected = new Set(targets.map((target) => target.harness));
  const siblings = prior.filter(
    (target): target is OwnedTargetV2 =>
      target.format === "owned-v2" && !selected.has(target.harness)
  );
  const claims = await validateBatch(base, pluginId, targets, siblings);
  const planningManifest = planningManifestFor(manifest, pluginId, selected);
  const { files: virtualFiles, readCurrent } = createVirtualFiles();
  const claimed = emptyClaimedOwnership();
  const issues: string[] = [];
  const plans: TargetPlan[] = [];
  for (const [targetIndex, target] of targets.entries()) {
    const originalPrior = targetFor(prior, target.harness);
    let effectivePrior = await maskPriorOwnership(originalPrior, claimed);
    let migratedRemoved = 0;
    if (
      effectivePrior?.format === "owned-v2" &&
      path.resolve(effectivePrior.dir) !== path.resolve(target.dir)
    ) {
      const cleanup = await planTarget(
        base,
        planningManifest,
        pluginId,
        {
          ...target,
          dir: effectivePrior.dir,
          files: [],
        },
        effectivePrior,
        issues,
        readCurrent,
        { claims, targetIndex: -1 }
      );
      await applyPlanVirtually(cleanup, virtualFiles, readCurrent);
      migratedRemoved = cleanup.summary.removed;
      effectivePrior = undefined;
    }
    const plan = await planTarget(
      base,
      planningManifest,
      pluginId,
      target,
      effectivePrior,
      issues,
      readCurrent,
      { claims, targetIndex }
    );
    plan.summary.removed += migratedRemoved;
    await applyPlanVirtually(plan, virtualFiles, readCurrent);
    await addTargetOwnership(claimed, plan.target);
    addPlanningOwner(planningManifest, plan.target, targetIndex);
    plans.push(plan);
  }
  if (issues.length) {
    throw new Error(`install conflicts:\n${issues.sort().join("\n")}`);
  }
  const touched = new Set(plans.map((plan) => plan.target.harness));
  manifest.plugins[pluginId] = {
    targets: [
      ...plans.map((plan) => plan.target),
      ...prior.filter((target) => !touched.has(target.harness)),
    ],
  };
  const mutations = virtualMutations(base, virtualFiles);
  const nextManifest = manifestBytes(manifest);
  if (
    mutations.length > 0 ||
    manifestState.contents === null ||
    !manifestState.contents.equals(nextManifest)
  ) {
    await runInstallTransaction(
      base,
      "install",
      pluginId,
      mutations,
      nextManifest,
      manifestState.expected
    );
  }
  return plans.map((plan) => plan.summary);
};

export const installPlugin = (
  base: string,
  pluginId: string,
  targets: InstallTargetInput[]
): Promise<InstallSummary[]> =>
  withInstallLock(base, () => installPluginUnlocked(base, pluginId, targets));

export interface UninstallSummary {
  harness: HarnessId;
  dir: string;
  removed: number;
  preserved: number;
}

interface UninstallPlan {
  target: OwnedTargetV2;
  writes: Write[];
  deletes: string[];
  summary: UninstallSummary;
}

const planUninstallTarget = async (
  base: string,
  manifest: ManifestV2,
  pluginId: string,
  target: OwnedTargetV2,
  readCurrent: ReadCurrent = readFile
): Promise<UninstallPlan> => {
  await validateStoredTarget(base, target);
  const writes: Write[] = [];
  const deletes: string[] = [];
  const summary: UninstallSummary = {
    dir: target.dir,
    harness: target.harness,
    preserved: 0,
    removed: 0,
  };
  for (const artifact of target.artifacts) {
    const full = await resolveSafePath(target.dir, artifact.path);
    const raw = await readCurrent(full);
    const others = findOtherArtifactOwners(
      manifest,
      pluginId,
      target.dir,
      artifact.path
    );
    if (raw === null) {
      continue;
    }
    if (artifact.kind === "file") {
      const hashes = others.map((owner) =>
        owner.kind === "file" ? owner.contentHash : owner.blockHash
      );
      sameHashOwners(others, hashes, full);
      if (
        artifact.origin !== "plugin" ||
        others.length > 0 ||
        sha256(raw) !== artifact.contentHash
      ) {
        summary.preserved += 1;
      } else {
        deletes.push(full);
        summary.removed += 1;
      }
    } else {
      const parsed = parseManagedBlock(raw.toString(), pluginId);
      if (
        !parsed ||
        artifact.origin !== "plugin" ||
        sha256(parsed.block) !== artifact.blockHash
      ) {
        summary.preserved += 1;
        continue;
      }
      const next = removeManagedBlock(
        raw.toString(),
        pluginId,
        artifact.insertedLeadingNewline
      );
      if (next === null) {
        summary.preserved += 1;
        continue;
      }
      if (
        next === "" &&
        others.length === 0 &&
        artifact.fileOrigin === "plugin"
      ) {
        deletes.push(full);
      } else {
        writes.push({ file: full, contents: next });
      }
      summary.removed += 1;
    }
  }
  for (const ownership of target.json) {
    const full = await resolveSafePath(target.dir, ownership.file);
    const raw = await readCurrent(full);
    if (raw === null) {
      continue;
    }
    const object = parseJsonObject(full, raw);
    const current = containerOf(full, object, ownership.container);
    let changed = false;
    for (const value of ownership.values) {
      const others = findOtherJsonOwners(
        manifest,
        pluginId,
        target.dir,
        ownership.file,
        ownership.container,
        value.key
      );
      sameHashOwners(
        others,
        others.map((owner) => owner.valueHash),
        full
      );
      if (
        current[value.key] !== undefined &&
        value.origin === "plugin" &&
        others.length === 0 &&
        jsonHash(current[value.key]) === value.valueHash
      ) {
        delete current[value.key];
        changed = true;
        summary.removed += 1;
      } else if (current[value.key] !== undefined) {
        summary.preserved += 1;
      }
    }
    setContainer(object, ownership.container, current);
    for (const value of ownership.topLevel) {
      const others = findOtherJsonOwners(
        manifest,
        pluginId,
        target.dir,
        ownership.file,
        ownership.container,
        value.key,
        true
      );
      sameHashOwners(
        others,
        others.map((owner) => owner.valueHash),
        full
      );
      if (
        object[value.key] !== undefined &&
        value.origin === "plugin" &&
        others.length === 0 &&
        jsonHash(object[value.key]) === value.valueHash
      ) {
        delete object[value.key];
        changed = true;
        summary.removed += 1;
      } else if (object[value.key] !== undefined) {
        summary.preserved += 1;
      }
    }
    if (changed) {
      if (ownership.fileOrigin === "preexisting") {
        summary.preserved += 1;
      }
      if (
        ownership.fileOrigin === "plugin" &&
        Object.keys(object).length === 0
      ) {
        deletes.push(full);
      } else {
        writes.push({
          file: full,
          contents: `${JSON.stringify(object, null, 2)}\n`,
        });
      }
    }
  }
  return { deletes, summary, target, writes };
};

const uninstallPluginUnlocked = async (
  base: string,
  pluginId: string
): Promise<UninstallSummary[]> => {
  const manifestState = await readManifestState(base);
  const { manifest } = manifestState;
  const entry = manifest.plugins[pluginId];
  if (!entry) {
    return [];
  }
  await Promise.all(
    entry.targets.map((target) => validateStoredTarget(base, target))
  );
  const legacy = entry.targets.filter(
    (target): target is LegacyTargetV1 => target.format === "legacy-v1"
  );
  if (legacy.length) {
    throw new Error(
      `cannot safely uninstall legacy install state for ${pluginId}; reinstall the same harnesses first`
    );
  }
  const { files: virtualFiles, readCurrent } = createVirtualFiles();
  const plans: UninstallPlan[] = [];
  for (const target of entry.targets) {
    const plan = await planUninstallTarget(
      base,
      manifest,
      pluginId,
      target as OwnedTargetV2,
      readCurrent
    );
    await applyPlanVirtually(plan, virtualFiles, readCurrent);
    plans.push(plan);
  }
  delete manifest.plugins[pluginId];
  const mutations = virtualMutations(base, virtualFiles);
  await runInstallTransaction(
    base,
    "uninstall",
    pluginId,
    mutations,
    manifestBytes(manifest),
    manifestState.expected
  );
  return plans.map((plan) => plan.summary);
};

export const uninstallPlugin = (
  base: string,
  pluginId: string
): Promise<UninstallSummary[]> =>
  withInstallLock(base, () => uninstallPluginUnlocked(base, pluginId));

const listInstalledUnlocked = async (base: string): Promise<string[]> =>
  Object.keys((await readManifest(base)).plugins);

export const listInstalled = (base: string): Promise<string[]> =>
  withInstallLock(base, () => listInstalledUnlocked(base));
