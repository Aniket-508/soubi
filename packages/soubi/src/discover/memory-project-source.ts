import path from "node:path";

import type { ProjectSource, ProjectSourceEntry } from "./project-source.js";

export const createMemoryProjectSource = (
  sourceFiles: Iterable<string>
): ProjectSource => {
  const files = new Set(
    [...sourceFiles].map((file) => path.posix.normalize(`/${file}`))
  );
  return {
    exists: (sourcePath) => {
      const normalized = path.posix.normalize(sourcePath);
      if (files.has(normalized)) {
        return Promise.resolve(true);
      }
      const prefix = normalized.endsWith("/") ? normalized : `${normalized}/`;
      return Promise.resolve(
        [...files].some((file) => file.startsWith(prefix))
      );
    },
    readDirectory: (sourcePath) => {
      const normalized = path.posix.normalize(sourcePath);
      const prefix = normalized === "/" ? "/" : `${normalized}/`;
      const entries = new Map<string, ProjectSourceEntry["kind"]>();
      for (const file of files) {
        if (!file.startsWith(prefix)) {
          continue;
        }
        const remainder = file.slice(prefix.length);
        if (!remainder) {
          continue;
        }
        const [name, ...rest] = remainder.split("/");
        if (name) {
          entries.set(name, rest.length > 0 ? "directory" : "file");
        }
      }
      return Promise.resolve(
        [...entries]
          .map(([name, kind]) => ({ kind, name }))
          .toSorted((left, right) => left.name.localeCompare(right.name))
      );
    },
  };
};
