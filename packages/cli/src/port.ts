import { promises as fs } from "node:fs";
import path from "node:path";

export interface PortResult {
  wrote: string[];
  notes: string[];
}

const readJson = async (
  p: string
): Promise<Record<string, unknown> | undefined> => {
  try {
    return JSON.parse(await fs.readFile(p, "utf-8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
};

const exists = async (p: string): Promise<boolean> => {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};

const copyDir = async (src: string, dest: string): Promise<string[]> => {
  const copied: string[] = [];
  const walk = async (cur: string, rel: string): Promise<void> => {
    const entries = await fs.readdir(cur, { withFileTypes: true });
    const ops: Promise<void>[] = [];
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      const nextRel = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) {
        ops.push(walk(full, nextRel));
      } else if (entry.isFile()) {
        ops.push(
          (async () => {
            const target = path.join(dest, nextRel);
            await fs.mkdir(path.dirname(target), { recursive: true });
            await fs.copyFile(full, target);
            copied.push(nextRel);
          })()
        );
      }
    }
    await Promise.all(ops);
  };
  await walk(src, "");
  return copied;
};

const findFirstExisting = async (
  dir: string,
  candidates: string[]
): Promise<string | undefined> => {
  const checks = await Promise.all(
    candidates.map(async (name) => {
      const p = path.join(dir, name);
      const found = await exists(p);
      return { found, name, p };
    })
  );
  const match = checks.find((c) => c.found);
  return match?.p;
};

const buildConfigFields = (
  manifest: Record<string, unknown> | undefined,
  fallbackId: string
): Record<string, unknown> => {
  const id = (manifest?.name as string) ?? fallbackId;
  const fields: Record<string, unknown> = { id };
  if (manifest?.description) {
    fields.description = manifest.description;
  }
  if (manifest?.version) {
    fields.version = manifest.version;
  }
  if (manifest?.author) {
    fields.author = manifest.author;
  }
  return fields;
};

const processHooks = async (
  srcDir: string,
  destDir: string,
  write: (rel: string, contents: string | Buffer) => Promise<void>
): Promise<void> => {
  const hooksJson = await readJson(path.join(srcDir, "hooks", "hooks.json"));
  const hooks = (hooksJson?.hooks ?? {}) as Record<string, unknown[]>;
  let hookIndex = 0;
  const hookOps: Promise<void>[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    for (const group of groups as Record<string, unknown>[]) {
      const matcher = group.matcher as string | undefined;
      const entries = (group.hooks ?? []) as Record<string, unknown>[];
      for (const entry of entries) {
        const command = String(entry.command ?? "");
        const name = `${event.toLowerCase()}-${hookIndex}`;
        hookIndex += 1;
        hookOps.push(
          write(
            path.join("hooks", `${name}.ts`),
            `import { defineHook } from "@soubi/runtime";\n\n` +
              `export default defineHook({\n` +
              `  event: ${JSON.stringify(event)},\n${
                matcher ? `  matcher: ${JSON.stringify(matcher)},\n` : ""
              }  handler: { type: "command", command: ${JSON.stringify(command)} },\n` +
              `});\n`
          )
        );
      }
    }
  }
  await Promise.all(hookOps);
};

const processMcp = async (
  srcDir: string,
  write: (rel: string, contents: string | Buffer) => Promise<void>,
  notes: string[]
): Promise<void> => {
  const mcp = await readJson(path.join(srcDir, ".mcp.json"));
  const servers = (mcp?.mcpServers ?? {}) as Record<string, unknown>;
  const portable = Object.fromEntries(
    Object.entries(servers).filter(([name]) => !name.endsWith("-tools"))
  );
  if (Object.keys(portable).length > 0) {
    await write(
      "mcp.ts",
      `import { defineMcpServers } from "@soubi/runtime";\n\n` +
        `export default defineMcpServers(${JSON.stringify(portable, null, 2)});\n`
    );
    notes.push(
      "Generated tool MCP servers (…-tools) were skipped; re-author tools in tools.ts."
    );
  }
};

export const portClaudePlugin = async (
  srcDir: string,
  destDir: string
): Promise<PortResult> => {
  const wrote: string[] = [];
  const notes: string[] = [];
  const write = async (
    rel: string,
    contents: string | Buffer
  ): Promise<void> => {
    const full = path.join(destDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, contents);
    wrote.push(rel);
  };

  const manifest = await readJson(
    path.join(srcDir, ".claude-plugin", "plugin.json")
  );
  const configFields = buildConfigFields(manifest, path.basename(srcDir));
  await write(
    "plugin.config.ts",
    `import { definePlugin } from "@soubi/runtime";\n\n` +
      `export default definePlugin(${JSON.stringify(configFields, null, 2)});\n`
  );

  const agentsMd = await findFirstExisting(srcDir, ["AGENTS.md", "CLAUDE.md"]);
  if (agentsMd) {
    await write("AGENTS.md", await fs.readFile(agentsMd));
  }

  await Promise.all(
    ["skills", "commands", "agents"].map(async (dir) => {
      const src = path.join(srcDir, dir);
      if (!(await exists(src))) {
        return;
      }
      const copied = await copyDir(src, path.join(destDir, dir));
      for (const c of copied) {
        wrote.push(path.join(dir, c));
      }
    })
  );

  await processHooks(srcDir, destDir, write);
  await processMcp(srcDir, write, notes);

  return { notes, wrote };
};
