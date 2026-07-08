/**
 * Load a plugin's `tools` module with live `execute` functions intact.
 *
 * The core router deliberately strips `execute` (it can't be serialized into
 * generated artifacts), so the `soubi tools --call` path re-imports the module
 * directly to run a tool locally for testing.
 */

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
      /* keep looking */
    }
  }
  if (!file) return [];
  const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  const raw = (mod.default ?? mod.tools) as LoadedTool | LoadedTool[] | undefined;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}
