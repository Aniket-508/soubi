import { promises as fs } from "node:fs";

export interface ProjectSourceEntry {
  kind: "directory" | "file";
  name: string;
}

/**
 * The filesystem surface needed to classify a Soubi project.
 *
 * Discovery deliberately depends on this interface rather than Node's
 * filesystem directly so classification and diagnostics remain hermetic.
 */
export interface ProjectSource {
  exists: (sourcePath: string) => Promise<boolean>;
  readDirectory: (sourcePath: string) => Promise<ProjectSourceEntry[]>;
}

export const diskProjectSource: ProjectSource = {
  exists: async (sourcePath) => {
    try {
      await fs.access(sourcePath);
      return true;
    } catch {
      return false;
    }
  },

  readDirectory: async (sourcePath) => {
    const entries = await fs.readdir(sourcePath, { withFileTypes: true });
    return entries
      .flatMap((entry): ProjectSourceEntry[] => {
        if (entry.isDirectory()) {
          return [{ kind: "directory", name: entry.name }];
        }
        if (entry.isFile()) {
          return [{ kind: "file", name: entry.name }];
        }
        return [];
      })
      .toSorted((left, right) => left.name.localeCompare(right.name));
  },
};
