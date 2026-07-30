import path from "node:path";

import { HARNESS_BY_ID } from "./adapters.js";
import type { HarnessId } from "./core/index.js";
import {
  isPathInside,
  normalizeArtifactPath,
  resolveContainedPath,
} from "./core/paths.js";

export const installDirFor = (harness: string): string => {
  const definition = HARNESS_BY_ID[harness as HarnessId];
  if (!definition) {
    throw new Error(`unknown built-in harness ${JSON.stringify(harness)}`);
  }
  return definition.installDir;
};

export const resolveInstallTarget = (base: string, harness: string): string => {
  const absoluteBase = path.resolve(base);
  const installDir = installDirFor(harness);
  if (installDir === ".") {
    return absoluteBase;
  }
  const target = resolveContainedPath(absoluteBase, installDir);
  if (!isPathInside(absoluteBase, target)) {
    throw new Error(
      `install target directory ${target} is outside selected base ${absoluteBase}`
    );
  }
  return target;
};

export const formatInstalledPath = (
  base: string,
  targetDir: string,
  artifactPath: string
): string => {
  const absoluteBase = path.resolve(base);
  const absoluteTarget = path.resolve(targetDir);
  if (!isPathInside(absoluteBase, absoluteTarget)) {
    throw new Error(
      `install target directory ${absoluteTarget} is outside selected base ${absoluteBase}`
    );
  }
  const artifact = resolveContainedPath(
    absoluteTarget,
    normalizeArtifactPath(artifactPath)
  );
  if (!isPathInside(absoluteBase, artifact)) {
    throw new Error(
      `artifact path ${JSON.stringify(artifactPath)} is outside selected base ${absoluteBase}`
    );
  }
  const relative = path.relative(absoluteBase, artifact);
  return relative === "" ? "." : relative.split(path.sep).join("/");
};
