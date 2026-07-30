import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { initPlugin } from "../../src/init.js";
import { scaffoldHarness } from "../../src/scaffold.js";

test("init creates a runnable Soubi plugin without installing when requested", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-init-"));
  const targetDir = path.join(root, "my-plugin");

  try {
    const result = await initPlugin({
      git: false,
      install: false,
      packageManager: "npm",
      targetDir,
    });

    assert.equal(result.targetDir, targetDir);
    assert.equal(result.installed, false);
    assert.equal(result.gitInitialized, false);
    assert.ok(result.files.includes("plugin.config.ts"));
    assert.ok(result.files.includes("skills/review/SKILL.md"));

    const packageJson = JSON.parse(
      await fs.readFile(path.join(targetDir, "package.json"), "utf-8")
    );
    assert.equal(packageJson.name, "my-plugin");
    assert.equal(packageJson.devDependencies["@types/node"], "^22.10.2");
    assert.equal(packageJson.devDependencies.soubi, "latest");
    assert.equal(packageJson.dependencies, undefined);
    assert.equal(packageJson.scripts.build, "soubi build .");
    assert.match(
      await fs.readFile(path.join(targetDir, "plugin.config.ts"), "utf-8"),
      /from "soubi"/u
    );

    await assert.rejects(
      initPlugin({
        git: false,
        install: false,
        packageManager: "npm",
        targetDir,
      }),
      /target directory is not empty/u
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("init in an existing project preserves package configuration and files", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-existing-"));
  const packagePath = path.join(root, "package.json");
  await fs.writeFile(
    packagePath,
    `${JSON.stringify(
      {
        dependencies: { react: "^19.0.0" },
        name: "existing-app",
        scripts: { dev: "next dev" },
      },
      null,
      2
    )}\n`
  );
  await fs.writeFile(path.join(root, "README.md"), "# Existing app\n");

  try {
    const result = await initPlugin({
      allowExisting: true,
      git: false,
      install: false,
      packageManager: "npm",
      targetDir: root,
    });
    const packageJson = JSON.parse(await fs.readFile(packagePath, "utf-8"));

    assert.equal(packageJson.name, "existing-app");
    assert.equal(packageJson.dependencies.react, "^19.0.0");
    assert.equal(packageJson.devDependencies["@types/node"], "^22.10.2");
    assert.equal(packageJson.devDependencies.soubi, "latest");
    assert.equal(packageJson.scripts.dev, "next dev");
    assert.equal(packageJson.scripts.build, "soubi build .");
    assert.equal(packageJson.scripts["soubi:build"], "soubi build .");
    assert.equal(
      await fs.readFile(path.join(root, "README.md"), "utf-8"),
      "# Existing app\n"
    );
    assert.ok(result.skipped.includes("README.md"));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("add-harness scaffolds source inside the single Soubi package", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-harness-"));

  try {
    const result = await scaffoldHarness(root, "my-harness", "My Harness");
    const adapterDir = path.join(
      root,
      "packages",
      "soubi",
      "src",
      "adapters",
      "my-harness"
    );

    assert.equal(result.adapterDir, adapterDir);
    assert.deepEqual(result.wrote, [
      "packages/soubi/src/adapters/my-harness/index.ts",
    ]);
    assert.match(
      await fs.readFile(path.join(adapterDir, "index.ts"), "utf-8"),
      /from "\.\.\/\.\.\/core\/index\.js"/u
    );
    await assert.rejects(
      fs.access(path.join(adapterDir, "package.json")),
      /ENOENT/u
    );
    await assert.rejects(
      fs.access(path.join(adapterDir, "tsconfig.json")),
      /ENOENT/u
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
