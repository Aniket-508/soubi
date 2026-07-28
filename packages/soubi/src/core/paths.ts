import path from "node:path";

const unsafePath = (value: string, reason: string): Error =>
  new Error(`unsafe artifact path ${JSON.stringify(value)}: ${reason}`);

/**
 * Convert a portable artifact path to slash-separated form after rejecting
 * paths that could escape an output root on POSIX or Windows.
 */
export const normalizeArtifactPath = (value: string): string => {
  if (value.length === 0) {
    throw unsafePath(value, "path is empty");
  }
  if (value.includes("\0")) {
    throw unsafePath(value, "path contains a NUL byte");
  }
  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw unsafePath(value, "path is absolute");
  }
  if (/^[a-z]:/iu.test(value)) {
    throw unsafePath(value, "path has a Windows drive prefix");
  }

  const segments = value.split(/[\\/]/u);
  if (
    segments.some(
      (segment) => segment.length === 0 || segment === "." || segment === ".."
    )
  ) {
    throw unsafePath(value, "path contains an empty, dot, or dot-dot segment");
  }
  return segments.join("/");
};

export const isPathInside = (root: string, candidate: string): boolean => {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
};

export const resolveContainedPath = (root: string, value: string): string => {
  const normalized = normalizeArtifactPath(value);
  const absoluteRoot = path.resolve(root);
  const candidate = path.resolve(absoluteRoot, ...normalized.split("/"));
  if (!isPathInside(absoluteRoot, candidate)) {
    throw new Error(
      `artifact path ${JSON.stringify(value)} is outside root ${absoluteRoot}`
    );
  }
  return candidate;
};
