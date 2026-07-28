import { promises as fs } from "node:fs";
import path from "node:path";

import type { OutputFile } from "./core/index.js";

export const writeFiles = async (
  destDir: string,
  files: OutputFile[]
): Promise<number> => {
  await Promise.all(
    files.map(async (file) => {
      const full = path.join(destDir, file.path);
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
