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

export const loadToolSpecs = async (rootDir: string): Promise<LoadedTool[]> => {
  const candidates = MODULE_EXTS.map((ext) =>
    path.join(rootDir, `tools${ext}`)
  );
  const results = await Promise.allSettled(
    candidates.map((c) => fs.access(c).then(() => c))
  );
  const file = results.find(
    (r): r is PromiseFulfilledResult<string> => r.status === "fulfilled"
  )?.value;
  if (!file) {
    return [];
  }
  const mod = (await import(pathToFileURL(file).href)) as Record<
    string,
    unknown
  >;
  const raw = (mod.default ?? mod.tools) as
    | LoadedTool
    | LoadedTool[]
    | undefined;
  if (!raw) {
    return [];
  }
  return Array.isArray(raw) ? raw : [raw];
};
