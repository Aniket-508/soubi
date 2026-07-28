import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { installPlugin, uninstallPlugin } from "../src/install.js";

interface McpFile {
  "amp.mcpServers"?: Record<string, { command?: string }>;
  mcpServers?: Record<string, { command?: string }>;
}

const readJson = async (filePath: string): Promise<McpFile> =>
  JSON.parse(await fs.readFile(filePath, "utf-8")) as McpFile;

const requireServers = (
  file: McpFile,
  container: "amp.mcpServers" | "mcpServers"
): Record<string, { command?: string }> => {
  const servers =
    container === "amp.mcpServers" ? file["amp.mcpServers"] : file.mcpServers;
  assert.ok(servers);
  return servers;
};

const assertCommand = (
  servers: Record<string, { command?: string }>,
  name: string,
  expected: string
): void => {
  const server = servers[name];
  assert.ok(server);
  assert.equal(server.command, expected);
};

test("install merges and uninstalls Amp, Kiro, and Droid MCP entries", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const ampFile = path.join(root, ".amp", "settings.json");
  const kiroFile = path.join(root, ".kiro", "settings", "mcp.json");
  const factoryDir = path.join(root, ".factory");
  const droidFile = path.join(factoryDir, "mcp.json");

  try {
    await fs.mkdir(path.dirname(ampFile), { recursive: true });
    await fs.mkdir(path.dirname(kiroFile), { recursive: true });
    await fs.mkdir(factoryDir, { recursive: true });
    await fs.writeFile(
      ampFile,
      `${JSON.stringify({ "amp.mcpServers": { existing: { command: "amp-existing" } } })}\n`
    );
    await fs.writeFile(
      kiroFile,
      `${JSON.stringify({ mcpServers: { existing: { command: "kiro-existing" } } })}\n`
    );
    await fs.writeFile(
      droidFile,
      `${JSON.stringify({ mcpServers: { existing: { command: "droid-existing" } } })}\n`
    );

    await installPlugin(root, "merge-test", [
      {
        dir: root,
        displayName: "Amp",
        files: [
          {
            contents: `${JSON.stringify({ "amp.mcpServers": { soubi: { command: "amp-soubi" } } })}\n`,
            path: ".amp/settings.json",
          },
        ],
        harness: "amp",
      },
      {
        dir: root,
        displayName: "Kiro CLI",
        files: [
          {
            contents: `${JSON.stringify({ mcpServers: { soubi: { command: "kiro-soubi" } } })}\n`,
            path: ".kiro/settings/mcp.json",
          },
        ],
        harness: "kiro",
      },
      {
        dir: factoryDir,
        displayName: "Factory Droid",
        files: [
          {
            contents: `${JSON.stringify({ mcpServers: { soubi: { command: "droid-soubi" } } })}\n`,
            path: "mcp.json",
          },
        ],
        harness: "droid",
      },
    ]);

    const installedAmp = requireServers(
      await readJson(ampFile),
      "amp.mcpServers"
    );
    const installedKiro = requireServers(
      await readJson(kiroFile),
      "mcpServers"
    );
    const installedDroid = requireServers(
      await readJson(droidFile),
      "mcpServers"
    );
    assertCommand(installedAmp, "existing", "amp-existing");
    assertCommand(installedAmp, "soubi", "amp-soubi");
    assertCommand(installedKiro, "existing", "kiro-existing");
    assertCommand(installedKiro, "soubi", "kiro-soubi");
    assertCommand(installedDroid, "existing", "droid-existing");
    assertCommand(installedDroid, "soubi", "droid-soubi");

    await uninstallPlugin(root, "merge-test");

    const uninstalledAmp = requireServers(
      await readJson(ampFile),
      "amp.mcpServers"
    );
    const uninstalledKiro = requireServers(
      await readJson(kiroFile),
      "mcpServers"
    );
    const uninstalledDroid = requireServers(
      await readJson(droidFile),
      "mcpServers"
    );
    assert.equal(uninstalledAmp.soubi, undefined);
    assertCommand(uninstalledAmp, "existing", "amp-existing");
    assert.equal(uninstalledKiro.soubi, undefined);
    assertCommand(uninstalledKiro, "existing", "kiro-existing");
    assert.equal(uninstalledDroid.soubi, undefined);
    assertCommand(uninstalledDroid, "existing", "droid-existing");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
