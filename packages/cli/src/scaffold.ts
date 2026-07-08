import { promises as fs } from "node:fs";
import path from "node:path";

export interface ScaffoldResult {
  packageDir: string;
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
  const packageDir = path.join(monorepoRoot, "packages", "adapters", id);
  const wrote: string[] = [];
  const write = async (rel: string, contents: string): Promise<void> => {
    const full = path.join(packageDir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, contents);
    wrote.push(path.relative(monorepoRoot, full));
  };

  const camel = id.replaceAll(/-(?<ch>[a-z])/gu, (_m, ch: string) =>
    ch.toUpperCase()
  );

  await write(
    "package.json",
    `${JSON.stringify(
      {
        dependencies: { "@soubi/core": "workspace:*" },
        main: "src/index.ts",
        name: `@soubi/adapter-${id}`,
        private: true,
        type: "module",
        types: "src/index.ts",
        version: "0.0.0",
      },
      null,
      2
    )}\n`
  );

  await write(
    "tsconfig.json",
    `${JSON.stringify(
      {
        compilerOptions: { outDir: "dist", rootDir: "src" },
        extends: "../../../tsconfig.base.json",
        include: ["src"],
        references: [{ path: "../../core" }],
      },
      null,
      2
    )}\n`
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
      `export default ${camel}Adapter;\n`
  );

  return {
    nextSteps: [
      `Add "${id}" to HarnessId and a capabilities block in packages/core/src/capabilities.ts.`,
      `Import ${camel}Adapter and add it to ADAPTERS + INSTALL_DIRS in packages/cli/src/adapters.ts.`,
      `Run \`pnpm install\` to link the new workspace package.`,
    ],
    packageDir,
    wrote,
  };
};
