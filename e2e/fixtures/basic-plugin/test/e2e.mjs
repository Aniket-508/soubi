import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const fixtureRoot = path.resolve(import.meta.dirname, "..");
const harnesses = "claude,codex,opencode";
const pluginId = "soubi-e2e-basic";

const runSoubi = async (args) => {
  try {
    return await execFileAsync("soubi", args, {
      cwd: fixtureRoot,
      encoding: "utf-8",
      env: { ...process.env, NO_COLOR: "1" },
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (error) {
    const details = error;
    throw new Error(
      `soubi ${args.join(" ")} failed\nstdout:\n${details.stdout ?? ""}\nstderr:\n${details.stderr ?? ""}`,
      { cause: error }
    );
  }
};

const assertFile = async (file) => {
  await access(file);
};

const assertMissing = async (file) => {
  await assert.rejects(access(file));
};

const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "soubi-e2e-"));

try {
  const outputRoot = path.join(temporaryRoot, "output");
  const installRoot = path.join(temporaryRoot, "install");

  const checked = await runSoubi(["check", ".", "--harness", harnesses]);
  assert.match(checked.stdout, /Summary: 3 built/u);
  assert.doesNotMatch(checked.stdout, /failure/iu);

  const built = await runSoubi([
    "build",
    ".",
    "--out",
    outputRoot,
    "--harness",
    harnesses,
  ]);
  assert.match(built.stdout, /Wrote 3 target\(s\)/u);

  const buildFiles = [
    path.join(outputRoot, "claude", ".claude-plugin", "plugin.json"),
    path.join(outputRoot, "claude", "skills", "inspect", "SKILL.md"),
    path.join(outputRoot, "codex", ".codex-plugin", "plugin.json"),
    path.join(outputRoot, "codex", "prompts", "audit.md"),
    path.join(outputRoot, "opencode", "aps.json"),
    path.join(outputRoot, "opencode", "plugin", `${pluginId}.ts`),
  ];
  await Promise.all(buildFiles.map(assertFile));

  const claudeManifest = JSON.parse(await readFile(buildFiles[0], "utf-8"));
  assert.equal(claudeManifest.name, pluginId);
  assert.equal(claudeManifest.version, "0.0.0");

  const toolResult = await runSoubi([
    "tools",
    ".",
    "--call",
    "echo",
    "--args",
    '{"value":"ready"}',
  ]);
  assert.deepEqual(JSON.parse(toolResult.stdout), { value: "ready" });

  const installed = await runSoubi([
    "install",
    ".",
    "--dest",
    installRoot,
    "--harness",
    harnesses,
  ]);
  assert.match(installed.stdout, /Soubi install/u);

  const installedFiles = [
    path.join(installRoot, ".claude", ".claude-plugin", "plugin.json"),
    path.join(installRoot, ".codex", ".codex-plugin", "plugin.json"),
    path.join(installRoot, ".opencode", "aps.json"),
    path.join(installRoot, ".soubi", "manifest.json"),
  ];
  await Promise.all(installedFiles.map(assertFile));

  const uninstalled = await runSoubi([
    "uninstall",
    "--id",
    pluginId,
    "--dest",
    installRoot,
  ]);
  assert.match(uninstalled.stdout, /Soubi uninstall/u);
  await Promise.all(installedFiles.slice(0, 3).map(assertMissing));

  process.stdout.write("Soubi E2E lifecycle passed.\n");
} finally {
  await rm(temporaryRoot, { force: true, recursive: true });
}
