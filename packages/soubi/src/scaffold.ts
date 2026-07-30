import { promises as fs } from "node:fs";
import path from "node:path";

export interface ScaffoldResult {
  adapterDir: string;
  wrote: string[];
  nextSteps: string[];
}

export const scaffoldHarness = async (
  monorepoRoot: string,
  id: string,
  displayName: string
): Promise<ScaffoldResult> => {
  if (!/^[a-z][a-z0-9-]*$/u.test(id)) {
    throw new Error(`harness id must be kebab-case (got "${id}").`);
  }
  const adapterDir = path.join(
    monorepoRoot,
    "packages",
    "soubi",
    "src",
    "adapters",
    id
  );
  const wrote: string[] = [];
  const write = async (rel: string, contents: string): Promise<void> => {
    const full = path.join(adapterDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, contents);
    wrote.push(path.relative(monorepoRoot, full));
  };

  const camel = id.replaceAll(/-(?<ch>[a-z])/gu, (_m, ch: string) =>
    ch.toUpperCase()
  );

  await write(
    "index.ts",
    `import { makeStubAdapter } from "../../core/index.js";\n\n` +
      `/**\n` +
      ` * ${displayName} adapter (stub).\n` +
      ` *\n` +
      ` * Replace \`makeStubAdapter\` with a real \`emit()\` once ${displayName}\n` +
      ` * capabilities are declared in packages/soubi/src/core/capabilities.ts.\n` +
      ` */\n` +
      `export const ${camel}Adapter = makeStubAdapter(\n` +
      `  ${JSON.stringify(id)},\n` +
      `  ${JSON.stringify(displayName)},\n` +
      `  ${JSON.stringify(`The ${displayName} adapter is not implemented yet.`)},\n` +
      `);\n\n` +
      `export default ${camel}Adapter;\n`
  );

  return {
    adapterDir,
    nextSteps: [
      `Add "${id}" to ALL_HARNESSES and declare its capabilities in packages/soubi/src/core/capabilities.ts.`,
      `Import ${camel}Adapter and add one defineHarness() descriptor in packages/soubi/src/adapters.ts.`,
      "Run `pnpm typecheck` and `pnpm test`.",
    ],
    wrote,
  };
};
