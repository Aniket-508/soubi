import { promises as fs } from "node:fs";
import path from "node:path";

import type { OutputFile } from "./core/index.js";
import { resolveSafePath } from "./install/filesystem/paths.js";

export const writeFiles = async (
  destDir: string,
  files: OutputFile[]
): Promise<number> => {
  const destinations = await Promise.all(
    files.map((file) => resolveSafePath(destDir, file.path))
  );
  await Promise.all(
    files.map(async (file, index) => {
      const full = destinations[index];
      if (!full) {
        throw new Error(`missing validated destination for ${file.path}`);
      }
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, file.contents);
      if (file.executable) {
        await fs.chmod(full, 0o755).catch(() => null);
      }
    })
  );
  return files.length;
};

export const rimraf = async (dir: string): Promise<void> => {
  await fs.rm(dir, { force: true, recursive: true });
};
