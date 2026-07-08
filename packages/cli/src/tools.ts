import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MODULE_EXTS = [".ts", ".tsx", ".mts", ".js", ".mjs"];

export interface LoadedTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  execute?: (args: Record<string, unknown>, ctx?: unknown) => unknown;
}

export async function loadToolSpecs(rootDir: string): Promise<LoadedTool[]> {
  let file: string | undefined;
  for (const ext of MODULE_EXTS) {
    const candidate = path.join(rootDir, `tools${ext}`);
    try {
      await fs.access(candidate);
      file = candidate;
      break;
    } catch {
    }
  }
  if (!file) return [];
  const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  const raw = (mod.default ?? mod.tools) as LoadedTool | LoadedTool[] | undefined;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}
