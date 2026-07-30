import { promises as fs } from "node:fs";
import path from "node:path";

import {
  isPathInside,
  normalizeArtifactPath,
  resolveContainedPath,
} from "../../core/paths.js";

const pathError = (root: string, value: string, detail: string): Error =>
  new Error(
    `artifact path ${JSON.stringify(value)} is unsafe for root ${path.resolve(root)}: ${detail}`
  );

const readExisting = async (
  root: string,
  value: string,
  candidate: string
): Promise<Awaited<ReturnType<typeof fs.lstat>> | null> => {
  try {
    return await fs.lstat(candidate);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw new Error(
      `cannot inspect artifact path ${JSON.stringify(value)} under root ${path.resolve(root)}: ${(error as Error).message}`,
      { cause: error }
    );
  }
};

const realpath = async (
  root: string,
  value: string,
  candidate: string
): Promise<string> => {
  try {
    return await fs.realpath(candidate);
  } catch (error) {
    throw new Error(
      `cannot resolve artifact path ${JSON.stringify(value)} under root ${path.resolve(root)}: ${(error as Error).message}`,
      { cause: error }
    );
  }
};

const existingRoot = async (root: string): Promise<string> => {
  const absoluteRoot = path.resolve(root);
  try {
    return await fs.realpath(absoluteRoot);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return absoluteRoot;
    }
    throw new Error(
      `cannot resolve output root ${absoluteRoot}: ${(error as Error).message}`,
      {
        cause: error,
      }
    );
  }
};

/**
 * Resolve an artifact path only after every existing component has been
 * checked for an escaping symlink. Missing components are safe to create.
 */
export const resolveSafePath = async (
  root: string,
  value: string
): Promise<string> => {
  const normalized = normalizeArtifactPath(value);
  const absoluteRoot = path.resolve(root);
  const candidate = resolveContainedPath(absoluteRoot, normalized);
  const selectedRoot = await existingRoot(absoluteRoot);
  const relative = path.relative(absoluteRoot, candidate);
  const components = relative === "" ? [] : relative.split(path.sep);
  const inspect = async (index: number, current: string): Promise<void> => {
    const state = await readExisting(absoluteRoot, value, current);
    if (state === null) {
      return;
    }
    if (state.isSymbolicLink()) {
      const resolved = await realpath(absoluteRoot, value, current);
      if (!isPathInside(selectedRoot, resolved)) {
        throw pathError(
          absoluteRoot,
          value,
          "an existing symlink escapes root"
        );
      }
    }
    const component = components[index];
    if (component) {
      return inspect(index + 1, path.join(current, component));
    }
  };

  await inspect(0, absoluteRoot);
  return candidate;
};

/** Ensure an install target directory is selected from within its install base. */
export const resolveSafeDirectory = async (
  base: string,
  directory: string
): Promise<string> => {
  const absoluteBase = path.resolve(base);
  const absoluteDirectory = path.resolve(directory);
  if (!isPathInside(absoluteBase, absoluteDirectory)) {
    throw new Error(
      `install target directory ${absoluteDirectory} is outside selected base ${absoluteBase}`
    );
  }
  const relative = path.relative(absoluteBase, absoluteDirectory);
  if (relative === "") {
    await existingRoot(absoluteBase);
    return absoluteDirectory;
  }
  return resolveSafePath(absoluteBase, relative.split(path.sep).join("/"));
};
