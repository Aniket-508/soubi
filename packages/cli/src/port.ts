/**
 * `soubi port` — reverse-generate a portable Soubi plugin from an existing
 * harness-native plugin (currently Claude Code, the richest source layout).
 *
 * It reads the native tree and re-expresses it in Soubi's file conventions:
 *   .claude-plugin/plugin.json → plugin.config.ts
 *   AGENTS.md / CLAUDE.md      → AGENTS.md
 *   skills/<n>/SKILL.md         → skills/<n>/SKILL.md  (+ co-located assets)
 *   commands/<n>.md             → commands/<n>.md
 *   agents/<n>.md               → agents/<n>.md
 *   hooks/hooks.json            → hooks/<event>.ts     (defineHook)
 *   .mcp.json                   → mcp.ts               (defineMcpServers)
 */

import { promises as fs } from "node:fs";
import path from "node:path";

export interface PortResult {
  wrote: string[];
  notes: string[];
}

export async function portClaudePlugin(
  srcDir: string,
  destDir: string,
): Promise<PortResult> {
  const wrote: string[] = [];
  const notes: string[] = [];
  const write = async (rel: string, contents: string | Buffer): Promise<void> => {
    const full = path.join(destDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, contents);
    wrote.push(rel);
  };

  // plugin.json → plugin.config.ts
  const manifest = await readJson(path.join(srcDir, ".claude-plugin", "plugin.json"));
  const id = (manifest?.name as string) ?? path.basename(srcDir);
  const configFields: Record<string, unknown> = { id };
  if (manifest?.description) configFields.description = manifest.description;
  if (manifest?.version) configFields.version = manifest.version;
  if (manifest?.author) configFields.author = manifest.author;
  await write(
    "plugin.config.ts",
    `import { definePlugin } from "@soubi/runtime";\n\n` +
      `export default definePlugin(${JSON.stringify(configFields, null, 2)});\n`,
  );

  // Instructions
  for (const candidate of ["AGENTS.md", "CLAUDE.md"]) {
    const p = path.join(srcDir, candidate);
    if (await exists(p)) {
      await write("AGENTS.md", await fs.readFile(p));
      break;
    }
  }

  // Copy tree-shaped features verbatim (Soubi reads these natively).
  for (const dir of ["skills", "commands", "agents"]) {
    const src = path.join(srcDir, dir);
    if (await exists(src)) {
      const copied = await copyDir(src, path.join(destDir, dir));
      for (const c of copied) wrote.push(path.join(dir, c));
    }
  }

  // hooks.json → defineHook TS files
  const hooksJson = await readJson(path.join(srcDir, "hooks", "hooks.json"));
  const hooks = (hooksJson?.hooks ?? {}) as Record<string, unknown[]>;
  let hookIndex = 0;
  for (const [event, groups] of Object.entries(hooks)) {
    for (const group of groups as Array<Record<string, unknown>>) {
      const matcher = group.matcher as string | undefined;
      const entries = (group.hooks ?? []) as Array<Record<string, unknown>>;
      for (const entry of entries) {
        const command = String(entry.command ?? "");
        const name = `${event.toLowerCase()}-${hookIndex++}`;
        await write(
          path.join("hooks", `${name}.ts`),
          `import { defineHook } from "@soubi/runtime";\n\n` +
            `export default defineHook({\n` +
            `  event: ${JSON.stringify(event)},\n` +
            (matcher ? `  matcher: ${JSON.stringify(matcher)},\n` : "") +
            `  handler: { type: "command", command: ${JSON.stringify(command)} },\n` +
            `});\n`,
        );
      }
    }
  }

  // .mcp.json → mcp.ts
  const mcp = await readJson(path.join(srcDir, ".mcp.json"));
  const servers = (mcp?.mcpServers ?? {}) as Record<string, unknown>;
  const portable = Object.fromEntries(
    Object.entries(servers).filter(([name]) => !name.endsWith("-tools")),
  );
  if (Object.keys(portable).length > 0) {
    await write(
      "mcp.ts",
      `import { defineMcpServers } from "@soubi/runtime";\n\n` +
        `export default defineMcpServers(${JSON.stringify(portable, null, 2)});\n`,
    );
    notes.push(
      "Generated tool MCP servers (…-tools) were skipped; re-author tools in tools.ts.",
    );
  }

  return { wrote, notes };
}

async function readJson(p: string): Promise<Record<string, unknown> | undefined> {
  try {
    return JSON.parse(await fs.readFile(p, "utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function copyDir(src: string, dest: string): Promise<string[]> {
  const copied: string[] = [];
  const walk = async (cur: string, rel: string): Promise<void> => {
    const entries = await fs.readdir(cur, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      const nextRel = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        await walk(full, nextRel);
      } else if (entry.isFile()) {
        const target = path.join(dest, nextRel);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(full, target);
        copied.push(nextRel);
      }
    }
  };
  await walk(src, "");
  return copied;
}
