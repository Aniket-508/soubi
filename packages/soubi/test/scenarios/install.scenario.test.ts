import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  installPlugin,
  listInstalled,
  uninstallPlugin,
} from "../../src/install/index.js";

interface McpFile {
  "amp.mcpServers"?: Record<string, { command?: string }>;
  mcp?: Record<string, { command?: string }>;
  mcpServers?: Record<string, { command?: string }>;
}

const readJson = async (filePath: string): Promise<McpFile> =>
  JSON.parse(await fs.readFile(filePath, "utf-8")) as McpFile;

const requireServers = (
  file: McpFile,
  container: "amp.mcpServers" | "mcp" | "mcpServers"
): Record<string, { command?: string }> => {
  let servers: Record<string, { command?: string }> | undefined;
  if (container === "amp.mcpServers") {
    servers = file["amp.mcpServers"];
  } else if (container === "mcp") {
    servers = file.mcp;
  } else {
    servers = file.mcpServers;
  }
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

const ampTarget = (root: string) => ({
  dir: root,
  displayName: "Amp",
  files: [
    {
      contents: `${JSON.stringify({ "amp.mcpServers": { soubi: { command: "soubi" } } })}\n`,
      path: ".amp/settings.json",
    },
  ],
  harness: "amp" as const,
});

test("install merges and uninstalls shared MCP entries", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const ampFile = path.join(root, ".amp", "settings.json");
  const kiroFile = path.join(root, ".kiro", "settings", "mcp.json");
  const factoryDir = path.join(root, ".factory");
  const droidFile = path.join(factoryDir, "mcp.json");
  const kiloFile = path.join(root, "kilo.json");
  const mastraFile = path.join(root, ".mastracode", "mcp.json");

  try {
    await fs.mkdir(path.dirname(ampFile), { recursive: true });
    await fs.mkdir(path.dirname(kiroFile), { recursive: true });
    await fs.mkdir(path.dirname(mastraFile), { recursive: true });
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
    await fs.writeFile(
      kiloFile,
      `${JSON.stringify({ mcp: { existing: { command: "kilo-existing" } } })}\n`
    );
    await fs.writeFile(
      mastraFile,
      `${JSON.stringify({ mcpServers: { existing: { command: "mastra-existing" } } })}\n`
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
      {
        dir: root,
        displayName: "Kilo Code CLI",
        files: [
          {
            contents: `${JSON.stringify({ mcp: { soubi: { command: "kilo-soubi" } } })}\n`,
            path: "kilo.json",
          },
        ],
        harness: "kilo",
      },
      {
        dir: root,
        displayName: "MastraCode",
        files: [
          {
            contents: `${JSON.stringify({ mcpServers: { soubi: { command: "mastra-soubi" } } })}\n`,
            path: ".mastracode/mcp.json",
          },
        ],
        harness: "mastracode",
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
    const installedKilo = requireServers(await readJson(kiloFile), "mcp");
    const installedMastra = requireServers(
      await readJson(mastraFile),
      "mcpServers"
    );
    assertCommand(installedAmp, "existing", "amp-existing");
    assertCommand(installedAmp, "soubi", "amp-soubi");
    assertCommand(installedKiro, "existing", "kiro-existing");
    assertCommand(installedKiro, "soubi", "kiro-soubi");
    assertCommand(installedDroid, "existing", "droid-existing");
    assertCommand(installedDroid, "soubi", "droid-soubi");
    assertCommand(installedKilo, "existing", "kilo-existing");
    assertCommand(installedKilo, "soubi", "kilo-soubi");
    assertCommand(installedMastra, "existing", "mastra-existing");
    assertCommand(installedMastra, "soubi", "mastra-soubi");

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
    const uninstalledKilo = requireServers(await readJson(kiloFile), "mcp");
    const uninstalledMastra = requireServers(
      await readJson(mastraFile),
      "mcpServers"
    );
    assert.equal(uninstalledAmp.soubi, undefined);
    assertCommand(uninstalledAmp, "existing", "amp-existing");
    assert.equal(uninstalledKiro.soubi, undefined);
    assertCommand(uninstalledKiro, "existing", "kiro-existing");
    assert.equal(uninstalledDroid.soubi, undefined);
    assertCommand(uninstalledDroid, "existing", "droid-existing");
    assert.equal(uninstalledKilo.soubi, undefined);
    assertCommand(uninstalledKilo, "existing", "kilo-existing");
    assert.equal(uninstalledMastra.soubi, undefined);
    assertCommand(uninstalledMastra, "existing", "mastra-existing");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("malformed manifests reject install, uninstall, and list without rewriting bytes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const manifest = path.join(root, ".soubi", "manifest.json");
  const contents = "{ malformed manifest\n";

  try {
    await fs.mkdir(path.dirname(manifest), { recursive: true });
    await fs.writeFile(manifest, contents);

    await assert.rejects(
      installPlugin(root, "test", [ampTarget(root)]),
      /manifest\.json/u
    );
    assert.equal(await fs.readFile(manifest, "utf-8"), contents);

    await assert.rejects(uninstallPlugin(root, "test"), /manifest\.json/u);
    assert.equal(await fs.readFile(manifest, "utf-8"), contents);

    await assert.rejects(listInstalled(root), /manifest\.json/u);
    assert.equal(await fs.readFile(manifest, "utf-8"), contents);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("unsupported and malformed manifest schemas reject before mutation", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const manifest = path.join(root, ".soubi", "manifest.json");

  try {
    await fs.mkdir(path.dirname(manifest), { recursive: true });
    const assertRejected = async (state: unknown): Promise<void> => {
      const contents = `${JSON.stringify(state)}\n`;
      await fs.writeFile(manifest, contents);
      await assert.rejects(
        installPlugin(root, "test", [ampTarget(root)]),
        /manifest\.json/u
      );
      assert.equal(await fs.readFile(manifest, "utf-8"), contents);
    };

    await assertRejected({ plugins: {}, version: 3 });
    await assertRejected({
      plugins: {
        test: { targets: [{ dir: root, files: [], harness: 1, json: [] }] },
      },
      version: 1,
    });
    await assertRejected({
      plugins: {
        test: {
          targets: [
            {
              dir: root,
              files: [],
              harness: "amp",
              json: [
                {
                  container: "amp.mcpServers",
                  file: ".amp/settings.json",
                  keys: [1],
                },
              ],
            },
          ],
        },
      },
      version: 1,
    });
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("malformed merge destinations reject installation without rewriting bytes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const file = path.join(root, ".amp", "settings.json");
  const contents = "{ malformed destination\n";

  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);

    await assert.rejects(
      installPlugin(root, "test", [ampTarget(root)]),
      /settings\.json/u
    );
    assert.equal(await fs.readFile(file, "utf-8"), contents);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("non-object JSON roots and merge containers reject without rewriting bytes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const file = path.join(root, ".amp", "settings.json");

  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const assertRejected = async (contents: string): Promise<void> => {
      await fs.writeFile(file, contents);
      await assert.rejects(
        installPlugin(root, "test", [ampTarget(root)]),
        /settings\.json/u
      );
      assert.equal(await fs.readFile(file, "utf-8"), contents);
    };

    await assertRejected("[]\n");
    await assertRejected('{"amp.mcpServers":[]}\n');
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("malformed shared JSON aborts uninstall before removing its manifest entry", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const manifest = path.join(root, ".soubi", "manifest.json");
  const sharedJson = path.join(root, ".amp", "settings.json");

  try {
    await installPlugin(root, "test", [ampTarget(root)]);
    const manifestContents = await fs.readFile(manifest, "utf-8");
    await fs.writeFile(sharedJson, "{ malformed shared JSON\n");

    await assert.rejects(uninstallPlugin(root, "test"), /settings\.json/u);
    assert.equal(await fs.readFile(manifest, "utf-8"), manifestContents);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("missing manifest and shared config initialize normally", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-install-"));
  const sharedJson = path.join(root, ".amp", "settings.json");

  try {
    await installPlugin(root, "test", [ampTarget(root)]);

    assertCommand(
      requireServers(await readJson(sharedJson), "amp.mcpServers"),
      "soubi",
      "soubi"
    );
    assert.deepEqual(await listInstalled(root), ["test"]);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
