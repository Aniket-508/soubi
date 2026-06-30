import { promises as fs } from "node:fs";
import path from "node:path";

import type { OutputFile } from "@soubi/core";

export async function writeFiles(
  destDir: string,
  files: OutputFile[],
): Promise<number> {
  let count = 0;
  for (const file of files) {
    const full = path.join(destDir, file.path);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.contents);
    if (file.executable) await fs.chmod(full, 0o755).catch(() => {});
    count++;
  }
  return count;
}

export async function rimraf(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}
