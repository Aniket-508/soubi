import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  isPathInside,
  normalizeArtifactPath,
  resolveContainedPath,
} from "../../src/core/paths.js";
import { uninstallPlugin } from "../../src/install/index.js";
import { writeFiles } from "../../src/io.js";

test("artifact paths normalize portable safe segments", () => {
  assert.equal(normalizeArtifactPath(".config/file.txt"), ".config/file.txt");
  assert.equal(normalizeArtifactPath(".cursor/mcp.json"), ".cursor/mcp.json");
  assert.equal(
    normalizeArtifactPath(".claude-plugin/plugin.json"),
    ".claude-plugin/plugin.json"
  );
  assert.equal(
    normalizeArtifactPath("nested\\child/file.txt"),
    "nested/child/file.txt"
  );
  assert.equal(
    resolveContainedPath("/tmp/soubi-root", "nested/file.txt"),
    path.join("/tmp/soubi-root", "nested", "file.txt")
  );
  assert.equal(
    isPathInside("/tmp/soubi-root", "/tmp/soubi-root/file.txt"),
    true
  );
  assert.equal(
    isPathInside("/tmp/soubi-root", "/tmp/soubi-other/file.txt"),
    false
  );
});

test("artifact paths reject traversal, roots, and Windows forms on every platform", () => {
  for (const value of [
    "",
    "\0",
    ".",
    "..",
    "nested/../escape",
    "nested//empty",
    "/absolute/file.txt",
    "C:\\drive\\file.txt",
    "C:relative-file.txt",
    "\\\\server\\share\\file.txt",
  ]) {
    assert.throws(() => normalizeArtifactPath(value), /unsafe artifact path/u);
  }
});

test("writer rejects outside paths before changing an outside sentinel", async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-path-parent-"));
  const root = path.join(parent, "root");
  const sentinel = path.join(parent, "sentinel.txt");
  const safeFile = path.join(root, "safe.txt");

  try {
    await fs.mkdir(root);
    await fs.writeFile(sentinel, "unchanged");
    await assert.rejects(
      writeFiles(root, [
        { contents: "safe", path: "safe.txt" },
        { contents: "overwrite", path: "../sentinel.txt" },
      ]),
      /unsafe artifact path/u
    );
    assert.equal(await fs.readFile(sentinel, "utf-8"), "unchanged");
    await assert.rejects(fs.access(safeFile), { code: "ENOENT" });
  } finally {
    await fs.rm(parent, { force: true, recursive: true });
  }
});

test("uninstall rejects a manifest target outside the selected base", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-path-root-"));
  const outside = await fs.mkdtemp(
    path.join(os.tmpdir(), "soubi-path-outside-")
  );
  const manifest = path.join(root, ".soubi", "manifest.json");
  const sentinel = path.join(outside, "sentinel.txt");
  const manifestContents = `${JSON.stringify({
    plugins: {
      test: {
        targets: [
          {
            dir: outside,
            files: ["sentinel.txt"],
            harness: "amp",
            json: [],
          },
        ],
      },
    },
    version: 1,
  })}\n`;

  try {
    await fs.mkdir(path.dirname(manifest), { recursive: true });
    await fs.writeFile(manifest, manifestContents);
    await fs.writeFile(sentinel, "unchanged");

    await assert.rejects(
      uninstallPlugin(root, "test"),
      /outside selected base/u
    );
    assert.equal(await fs.readFile(sentinel, "utf-8"), "unchanged");
    assert.equal(await fs.readFile(manifest, "utf-8"), manifestContents);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
    await fs.rm(outside, { force: true, recursive: true });
  }
});

test("writer permits contained symlinks and rejects escaping symlinks", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-path-root-"));
  const outside = await fs.mkdtemp(
    path.join(os.tmpdir(), "soubi-path-outside-")
  );
  const contained = path.join(root, "contained");
  const containedLink = path.join(root, "contained-link");
  const outsideLink = path.join(root, "outside-link");
  const sentinel = path.join(outside, "sentinel.txt");

  try {
    await fs.mkdir(contained);
    await fs.writeFile(sentinel, "unchanged");
    try {
      await fs.symlink(contained, containedLink);
      await fs.symlink(outside, outsideLink);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === "EACCES" || code === "EPERM") {
        t.skip(`symlinks are not permitted: ${code}`);
        return;
      }
      throw error;
    }

    await writeFiles(root, [
      { contents: "inside", path: "contained-link/file.txt" },
    ]);
    assert.equal(
      await fs.readFile(path.join(contained, "file.txt"), "utf-8"),
      "inside"
    );
    await assert.rejects(
      writeFiles(root, [
        { contents: "overwrite", path: "outside-link/sentinel.txt" },
      ]),
      /symlink escapes root/u
    );
    assert.equal(await fs.readFile(sentinel, "utf-8"), "unchanged");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
    await fs.rm(outside, { force: true, recursive: true });
  }
});
