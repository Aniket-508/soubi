/**
 * `soubi add-harness <id>` — scaffold a new adapter package.
 *
 * Emits a `packages/adapters/<id>` package wired as a stub adapter, and prints
 * the two remaining wiring steps (declare capabilities in core, register in the
 * CLI adapter list) so the two-step "adding a harness" flow in the docs is a
 * single command plus a copy-paste.
 */

import { promises as fs } from "node:fs";
import path from "node:path";

export interface ScaffoldResult {
  packageDir: string;
  wrote: string[];
  nextSteps: string[];
}

export async function scaffoldHarness(
  monorepoRoot: string,
  id: string,
  displayName: string,
): Promise<ScaffoldResult> {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error(`harness id must be kebab-case (got "${id}").`);
  }
  const packageDir = path.join(monorepoRoot, "packages", "adapters", id);
  const wrote: string[] = [];
  const write = async (rel: string, contents: string): Promise<void> => {
    const full = path.join(packageDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, contents);
    wrote.push(path.relative(monorepoRoot, full));
  };

  const camel = id.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());

  await write(
    "package.json",
    JSON.stringify(
      {
        name: `@soubi/adapter-${id}`,
        version: "0.0.0",
        private: true,
        type: "module",
        main: "src/index.ts",
        types: "src/index.ts",
        dependencies: { "@soubi/core": "workspace:*" },
      },
      null,
      2,
    ) + "\n",
  );

  await write(
    "tsconfig.json",
    JSON.stringify(
      {
        extends: "../../../tsconfig.base.json",
        compilerOptions: { outDir: "dist", rootDir: "src" },
        include: ["src"],
        references: [{ path: "../../core" }],
      },
      null,
      2,
    ) + "\n",
  );

  await write(
    path.join("src", "index.ts"),
    `import { makeStubAdapter } from "@soubi/core";\n\n` +
      `/**\n` +
      ` * ${displayName} adapter (stub).\n` +
      ` *\n` +
      ` * Replace \`makeStubAdapter\` with a real \`emit()\` once ${displayName}\n` +
      ` * capabilities are declared in packages/core/src/capabilities.ts.\n` +
      ` */\n` +
      `export const ${camel}Adapter = makeStubAdapter(\n` +
      `  ${JSON.stringify(id)},\n` +
      `  ${JSON.stringify(displayName)},\n` +
      `  ${JSON.stringify(`The ${displayName} adapter is not implemented yet.`)},\n` +
      `);\n\n` +
      `export default ${camel}Adapter;\n`,
  );

  return {
    packageDir,
    wrote,
    nextSteps: [
      `Add "${id}" to HarnessId and a capabilities block in packages/core/src/capabilities.ts.`,
      `Import ${camel}Adapter and add it to ADAPTERS + INSTALL_DIRS in packages/cli/src/adapters.ts.`,
      `Run \`pnpm install\` to link the new workspace package.`,
    ],
  };
}
