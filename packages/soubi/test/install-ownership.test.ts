/* eslint-disable @typescript-eslint/no-non-null-assertion, require-unicode-regexp, sort-keys, unicorn/no-await-expression-member */
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { managedInstructions } from "../src/core/emission.js";
import { installPlugin, uninstallPlugin } from "../src/install.js";

const json = (server: unknown): string =>
  `${JSON.stringify({ "amp.mcpServers": { server } })}\n`;
const target = (
  root: string,
  contents: string,
  rel = "thing.txt",
  executable = false
) => [
  {
    dir: root,
    displayName: "Amp",
    files: [
      { contents, path: rel, ...(executable ? { executable: true } : {}) },
    ],
    harness: "amp" as const,
  },
];
const read = (file: string): Promise<string> => fs.readFile(file, "utf-8");

test("ownership table: plain files, sharing, edits, conflicts, and preflight", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, "thing.txt");
  try {
    // 1 absent plain create/remove; 2 identical preexisting is retained.
    await installPlugin(root, "one", target(root, "one\n"));
    assert.equal(await read(file), "one\n");
    assert.equal((await uninstallPlugin(root, "one"))[0]?.removed, 1);
    await fs.writeFile(file, "one\n");
    await installPlugin(root, "one", target(root, "one\n"));
    assert.equal((await uninstallPlugin(root, "one"))[0]?.preserved, 1);
    assert.equal(await read(file), "one\n");

    // 3/5 different content and executable mode conflict without mutation.
    await assert.rejects(
      installPlugin(root, "one", target(root, "two\n")),
      /conflicts/u
    );
    assert.equal(await read(file), "one\n");
    await installPlugin(root, "one", target(root, "one\n", "thing.txt", true));
    await assert.rejects(
      installPlugin(root, "two", target(root, "one\n", "thing.txt", false)),
      /executable/u
    );
    await uninstallPlugin(root, "one");
    await fs.rm(file, { force: true });

    // 4 identical plugin content is shared until the last plugin leaves.
    await installPlugin(root, "one", target(root, "shared\n"));
    await installPlugin(root, "two", target(root, "shared\n"));
    await uninstallPlugin(root, "one");
    assert.equal(await read(file), "shared\n");
    await uninstallPlugin(root, "two");
    await assert.rejects(read(file));

    // 6 user edit blocks reinstall and is preserved by uninstall.
    await installPlugin(root, "one", target(root, "owned\n"));
    await fs.writeFile(file, "edited\n");
    await assert.rejects(
      installPlugin(root, "one", target(root, "owned\n")),
      /modified/u
    );
    assert.equal((await uninstallPlugin(root, "one"))[0]?.preserved, 1);
    assert.equal(await read(file), "edited\n");

    // 15 a later target conflict leaves earlier target unchanged.
    const other = path.join(root, "other.txt");
    await fs.writeFile(other, "user\n");
    await assert.rejects(
      installPlugin(root, "one", [
        ...target(root, "first\n"),
        {
          ...target(root, "later\n", "other.txt")[0]!,
          displayName: "Kiro",
          harness: "kiro" as const,
        },
      ]),
      /conflicts/u
    );
    assert.equal(await read(file), "edited\n");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: managed blocks preserve surrounding and other plugins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, "AGENTS.md");
  try {
    await fs.writeFile(file, "before\n");
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "one"), "AGENTS.md")
    );
    await installPlugin(
      root,
      "two",
      target(root, managedInstructions("two", "two"), "AGENTS.md")
    );
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "one changed"), "AGENTS.md")
    );
    await uninstallPlugin(root, "one");
    const after = await read(file);
    assert.match(after, /before/);
    assert.match(after, /soubi:two/);
    assert.doesNotMatch(after, /soubi:one/);
    // 8 duplicate/incomplete markers fail closed.
    await fs.writeFile(
      file,
      `${after}<!-- soubi:one START (managed — edit the plugin source, not this file) -->`
    );
    await assert.rejects(
      installPlugin(
        root,
        "one",
        target(root, managedInstructions("one", "x"), "AGENTS.md")
      ),
      /markers/u
    );
    await uninstallPlugin(root, "two");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: JSON ownership hashes keys and preserves origins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, ".amp", "settings.json");
  try {
    // 9/10/13 JSON absent, object key order identity, array/type distinction, and origin preservation.
    await installPlugin(
      root,
      "one",
      target(root, json({ a: 1, b: 2 }), ".amp/settings.json")
    );
    await installPlugin(
      root,
      "two",
      target(root, json({ a: 1, b: 2 }), ".amp/settings.json")
    );
    await uninstallPlugin(root, "one");
    assert.ok((await read(file)).includes('"server"'));
    await uninstallPlugin(root, "two");
    await assert.rejects(read(file));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, `${JSON.stringify({ $schema: "x" })}\n`);
    await installPlugin(
      root,
      "one",
      target(root, json({ command: "a" }), ".amp/settings.json")
    );
    const result = await uninstallPlugin(root, "one");
    assert.ok((result[0]?.preserved ?? 0) >= 1);
    assert.match(await read(file), /\$schema/);

    // Different JSON values conflict; a user edit is retained on uninstall.
    await installPlugin(
      root,
      "one",
      target(root, json({ values: [1] }), ".amp/settings.json")
    );
    await assert.rejects(
      installPlugin(
        root,
        "two",
        target(root, json({ values: ["1"] }), ".amp/settings.json")
      ),
      /conflicts/u
    );
    await fs.writeFile(
      file,
      `${JSON.stringify({ "amp.mcpServers": { server: { values: [2] } }, $schema: "x" })}\n`
    );
    const edited = await uninstallPlugin(root, "one");
    assert.ok((edited[0]?.preserved ?? 0) >= 1);
    assert.match(await read(file), /values/);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: legacy migration and uninstall fail closed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const manifest = path.join(root, ".soubi", "manifest.json");
  try {
    await fs.mkdir(path.dirname(manifest), { recursive: true });
    await fs.writeFile(path.join(root, "old.txt"), "old\n");
    await fs.writeFile(
      manifest,
      `${JSON.stringify({ plugins: { one: { targets: [{ harness: "amp", dir: root, files: ["old.txt"], json: [] }] } }, version: 1 })}\n`
    );
    // 11 partial/mismatched output is not promoted; 12 uninstall tells the user to reinstall.
    await assert.rejects(
      installPlugin(root, "one", target(root, "new\n")),
      /legacy target is stale/u
    );
    await assert.rejects(
      uninstallPlugin(root, "one"),
      /reinstall.*same harnesses/u
    );
    assert.equal(await read(path.join(root, "old.txt")), "old\n");

    await installPlugin(root, "one", target(root, "old\n", "old.txt"));
    const promoted = JSON.parse(await read(manifest)) as { version: number };
    assert.equal(promoted.version, 2);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership manifest stores only hashes and origins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  try {
    // 14 no generated commands, args, env, secret, or full content is retained.
    await installPlugin(
      root,
      "one",
      target(root, "TOP_SECRET=not-in-manifest\n")
    );
    const manifest = await read(path.join(root, ".soubi", "manifest.json"));
    assert.match(manifest, /contentHash/);
    assert.match(manifest, /origin/);
    assert.doesNotMatch(manifest, /TOP_SECRET/);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
