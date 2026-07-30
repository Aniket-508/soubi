/* eslint-disable @typescript-eslint/no-non-null-assertion */
import { createHash } from "node:crypto";
import path from "node:path";

import { managedInstructionMarkers } from "../../core/emission.js";
import type { HarnessId } from "../../core/index.js";
import { normalizeArtifactPath } from "../../core/paths.js";

export type Origin = "plugin" | "preexisting";

export interface LegacyTargetV1 {
  format: "legacy-v1";
  harness: HarnessId;
  dir: string;
  files: string[];
  json: { file: string; container: string; keys: string[] }[];
}

export interface OwnedArtifactFile {
  kind: "file";
  path: string;
  contentHash: string;
  executable: boolean;
  origin: Origin;
}

export interface OwnedArtifactBlock {
  kind: "managed-block";
  path: string;
  blockHash: string;
  insertedLeadingNewline: boolean;
  fileOrigin: Origin;
  origin: Origin;
}

export type OwnedArtifact = OwnedArtifactFile | OwnedArtifactBlock;

export interface OwnedJsonValue {
  key: string;
  valueHash: string;
  origin: Origin;
}

export interface OwnedJsonContainer {
  file: string;
  container: string;
  fileOrigin: Origin;
  values: OwnedJsonValue[];
  topLevel: OwnedJsonValue[];
}

export interface OwnedTargetV2 {
  format: "owned-v2";
  harness: HarnessId;
  dir: string;
  artifacts: OwnedArtifact[];
  json: OwnedJsonContainer[];
}

export type InstalledTargetV2 = LegacyTargetV1 | OwnedTargetV2;

export interface ManifestV2 {
  version: 2;
  plugins: Record<string, { targets: InstalledTargetV2[] }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const exactKeys = (value: Record<string, unknown>, keys: string[]): boolean =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => key in value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

const isOrigin = (value: unknown): value is Origin =>
  value === "plugin" || value === "preexisting";

export const invalidInstallState = (file: string, detail: string): Error =>
  new Error(`invalid install state at ${file}: ${detail}`);

export const sha256 = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

/** JSON identity intentionally ignores object member order but preserves arrays and types. */
export const canonicalJson = (value: unknown): string => {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("cannot hash a non-JSON number");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .toSorted()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  throw new Error("cannot hash a non-JSON value");
};

export const jsonHash = (value: unknown): string =>
  sha256(canonicalJson(value));

const validateLegacy = (
  file: string,
  value: Record<string, unknown>,
  where: string
): LegacyTargetV1 => {
  if (
    !exactKeys(value, ["format", "harness", "dir", "files", "json"]) ||
    value.format !== "legacy-v1" ||
    typeof value.harness !== "string" ||
    typeof value.dir !== "string" ||
    !isStringArray(value.files) ||
    !Array.isArray(value.json)
  ) {
    throw invalidInstallState(file, `expected ${where} legacy-v1 target`);
  }
  const json = value.json.map((entry, index) => {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, ["file", "container", "keys"]) ||
      typeof entry.file !== "string" ||
      typeof entry.container !== "string" ||
      !isStringArray(entry.keys)
    ) {
      throw invalidInstallState(
        file,
        `expected ${where}.json.${index} file/container strings and keys string array`
      );
    }
    return {
      container: entry.container,
      file: normalizeArtifactPath(entry.file),
      keys: entry.keys,
    };
  });
  return {
    dir: value.dir,
    files: value.files.map(normalizeArtifactPath),
    format: "legacy-v1",
    harness: value.harness as HarnessId,
    json,
  };
};

const validateValue = (
  file: string,
  value: unknown,
  where: string
): OwnedJsonValue => {
  if (
    !isRecord(value) ||
    !exactKeys(value, ["key", "valueHash", "origin"]) ||
    typeof value.key !== "string" ||
    !isHash(value.valueHash) ||
    !isOrigin(value.origin)
  ) {
    throw invalidInstallState(
      file,
      `expected ${where} key, SHA-256 hash, and origin`
    );
  }
  return { key: value.key, origin: value.origin, valueHash: value.valueHash };
};

const validateOwned = (
  file: string,
  value: Record<string, unknown>,
  where: string
): OwnedTargetV2 => {
  if (
    !exactKeys(value, ["format", "harness", "dir", "artifacts", "json"]) ||
    value.format !== "owned-v2" ||
    typeof value.harness !== "string" ||
    typeof value.dir !== "string" ||
    !Array.isArray(value.artifacts) ||
    !Array.isArray(value.json)
  ) {
    throw invalidInstallState(file, `expected ${where} owned-v2 target`);
  }
  const artifacts = value.artifacts.map((artifact, index): OwnedArtifact => {
    if (
      !isRecord(artifact) ||
      typeof artifact.kind !== "string" ||
      typeof artifact.path !== "string" ||
      !isOrigin(artifact.origin)
    ) {
      throw invalidInstallState(
        file,
        `expected ${where}.artifacts.${index} artifact`
      );
    }
    if (
      artifact.kind === "file" &&
      exactKeys(artifact, [
        "kind",
        "path",
        "contentHash",
        "executable",
        "origin",
      ]) &&
      isHash(artifact.contentHash) &&
      typeof artifact.executable === "boolean"
    ) {
      return {
        contentHash: artifact.contentHash,
        executable: artifact.executable,
        kind: "file",
        origin: artifact.origin,
        path: normalizeArtifactPath(artifact.path),
      };
    }
    if (
      artifact.kind === "managed-block" &&
      exactKeys(artifact, [
        "kind",
        "path",
        "blockHash",
        "insertedLeadingNewline",
        "fileOrigin",
        "origin",
      ]) &&
      isHash(artifact.blockHash) &&
      typeof artifact.insertedLeadingNewline === "boolean" &&
      isOrigin(artifact.fileOrigin)
    ) {
      return {
        blockHash: artifact.blockHash,
        fileOrigin: artifact.fileOrigin,
        insertedLeadingNewline: artifact.insertedLeadingNewline,
        kind: "managed-block",
        origin: artifact.origin,
        path: normalizeArtifactPath(artifact.path),
      };
    }
    throw invalidInstallState(
      file,
      `expected ${where}.artifacts.${index} valid artifact`
    );
  });
  const json = value.json.map((entry, index): OwnedJsonContainer => {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, [
        "file",
        "container",
        "fileOrigin",
        "values",
        "topLevel",
      ]) ||
      typeof entry.file !== "string" ||
      typeof entry.container !== "string" ||
      !isOrigin(entry.fileOrigin) ||
      !Array.isArray(entry.values) ||
      !Array.isArray(entry.topLevel)
    ) {
      throw invalidInstallState(
        file,
        `expected ${where}.json.${index} valid JSON ownership`
      );
    }
    return {
      container: entry.container,
      file: normalizeArtifactPath(entry.file),
      fileOrigin: entry.fileOrigin,
      topLevel: entry.topLevel.map((item, i) =>
        validateValue(file, item, `${where}.json.${index}.topLevel.${i}`)
      ),
      values: entry.values.map((item, i) =>
        validateValue(file, item, `${where}.json.${index}.values.${i}`)
      ),
    };
  });
  return {
    artifacts,
    dir: value.dir,
    format: "owned-v2",
    harness: value.harness as HarnessId,
    json,
  };
};

/** Strictly parse both the historic v1 shape and the v2 ownership envelope. */
export const validateManifest = (
  file: string,
  value: Record<string, unknown>
): ManifestV2 => {
  if (value.version === 1) {
    if (!exactKeys(value, ["version", "plugins"]) || !isRecord(value.plugins)) {
      throw invalidInstallState(
        file,
        "expected manifest version 1 plugins object"
      );
    }
    const plugins: ManifestV2["plugins"] = {};
    for (const [id, entry] of Object.entries(value.plugins)) {
      if (
        !isRecord(entry) ||
        !exactKeys(entry, ["targets"]) ||
        !Array.isArray(entry.targets)
      ) {
        throw invalidInstallState(
          file,
          `expected plugins.${id}.targets to be an array`
        );
      }
      plugins[id] = {
        targets: entry.targets.map((target, index) => {
          if (!isRecord(target)) {
            throw invalidInstallState(
              file,
              `expected plugins.${id}.targets.${index} to be a JSON object`
            );
          }
          // v1 records did not have a format discriminator; promotion is in memory only.
          return validateLegacy(
            file,
            { ...target, format: "legacy-v1" },
            `plugins.${id}.targets.${index}`
          );
        }),
      };
    }
    return { plugins, version: 2 };
  }
  if (
    value.version !== 2 ||
    !exactKeys(value, ["version", "plugins"]) ||
    !isRecord(value.plugins)
  ) {
    throw invalidInstallState(
      file,
      "expected manifest version 1 or 2 with plugins object"
    );
  }
  const plugins: ManifestV2["plugins"] = {};
  for (const [id, entry] of Object.entries(value.plugins)) {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, ["targets"]) ||
      !Array.isArray(entry.targets)
    ) {
      throw invalidInstallState(
        file,
        `expected plugins.${id}.targets to be an array`
      );
    }
    plugins[id] = {
      targets: entry.targets.map((target, index) => {
        if (!isRecord(target)) {
          throw invalidInstallState(
            file,
            `expected plugins.${id}.targets.${index} to be a JSON object`
          );
        }
        return target.format === "legacy-v1"
          ? validateLegacy(file, target, `plugins.${id}.targets.${index}`)
          : validateOwned(file, target, `plugins.${id}.targets.${index}`);
      }),
    };
  }
  return { plugins, version: 2 };
};

export const canonicalTarget = (dir: string): string => path.resolve(dir);

export const otherOwnedTargets = (
  manifest: ManifestV2,
  pluginId: string,
  dir: string
): OwnedTargetV2[] =>
  Object.entries(manifest.plugins)
    .flatMap(([id, plugin]) => (id === pluginId ? [] : plugin.targets))
    .filter(
      (target): target is OwnedTargetV2 =>
        target.format === "owned-v2" &&
        canonicalTarget(target.dir) === canonicalTarget(dir)
    );

export const findOtherArtifactOwners = (
  manifest: ManifestV2,
  pluginId: string,
  dir: string,
  artifactPath: string
): OwnedArtifact[] =>
  otherOwnedTargets(manifest, pluginId, dir)
    .flatMap((target) => target.artifacts)
    .filter((artifact) => artifact.path === artifactPath);

export const findOtherJsonOwners = (
  manifest: ManifestV2,
  pluginId: string,
  dir: string,
  file: string,
  container: string,
  key: string,
  topLevel = false
): OwnedJsonValue[] =>
  otherOwnedTargets(manifest, pluginId, dir)
    .flatMap((target) => target.json)
    .filter((entry) => entry.file === file && entry.container === container)
    .flatMap((entry) => (topLevel ? entry.topLevel : entry.values))
    .filter((value) => value.key === key);

export interface ManagedBlock {
  start: number;
  end: number;
  block: string;
}

/** Fail closed for malformed markers belonging to this plugin; other plugins are opaque text. */
export const parseManagedBlock = (
  contents: string,
  pluginId: string
): ManagedBlock | null => {
  const { start, end } = managedInstructionMarkers(pluginId);
  const starts: number[] = [];
  let index = contents.indexOf(start);
  while (index !== -1) {
    starts.push(index);
    index = contents.indexOf(start, index + start.length);
  }
  const ends: number[] = [];
  index = contents.indexOf(end);
  while (index !== -1) {
    ends.push(index);
    index = contents.indexOf(end, index + end.length);
  }
  if (starts.length === 0 && ends.length === 0) {
    if (contents.includes(`<!-- soubi:${pluginId}`)) {
      throw new Error(
        `invalid managed instruction markers for plugin ${pluginId}`
      );
    }
    return null;
  }
  if (starts.length !== 1 || ends.length !== 1 || ends[0]! < starts[0]!) {
    throw new Error(
      `invalid managed instruction markers for plugin ${pluginId}`
    );
  }
  const after = ends[0]! + end.length;
  const blockEnd =
    contents.slice(after, after + 1) === "\n" ? after + 1 : after;
  return {
    block: contents.slice(starts[0]!, blockEnd),
    end: blockEnd,
    start: starts[0]!,
  };
};

export const isExactManagedOutput = (
  contents: string,
  pluginId: string
): boolean => {
  const parsed = parseManagedBlock(contents, pluginId);
  return (
    parsed !== null && parsed.start === 0 && parsed.end === contents.length
  );
};

export const spliceManagedBlock = (
  contents: string,
  pluginId: string,
  block: string
): { contents: string; insertedLeadingNewline: boolean } => {
  const parsed = parseManagedBlock(contents, pluginId);
  if (parsed) {
    return {
      contents: `${contents.slice(0, parsed.start)}${block}${contents.slice(parsed.end)}`,
      insertedLeadingNewline: false,
    };
  }
  if (contents.length === 0) {
    return { contents: block, insertedLeadingNewline: false };
  }
  return { contents: `${contents}\n${block}`, insertedLeadingNewline: true };
};

export const removeManagedBlock = (
  contents: string,
  pluginId: string,
  insertedLeadingNewline: boolean
): string | null => {
  const parsed = parseManagedBlock(contents, pluginId);
  if (!parsed) {
    return null;
  }
  let before = contents.slice(0, parsed.start);
  if (insertedLeadingNewline && before.endsWith("\n")) {
    before = before.slice(0, -1);
  }
  return `${before}${contents.slice(parsed.end)}`;
};
