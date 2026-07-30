import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ADAPTERS } from "../src/adapters.js";
import { compile } from "../src/compiler/index.js";
import { scanPlugin } from "../src/core/index.js";
import {
  formatInstalledPath,
  installDirFor,
  resolveInstallTarget,
} from "../src/install-layout.js";

const root = path.dirname(
  fileURLToPath(new URL("../../../package.json", import.meta.url))
);
const plugin = await scanPlugin(path.join(root, "examples", "diff-river"));
const result = compile(plugin, ADAPTERS, {
  only: ["cursor", "copilot", "windsurf"],
});

const installedPaths = (harness: "cursor" | "copilot" | "windsurf") => {
  const output = result.outputs.find((item) => item.harness === harness);
  assert.ok(output, `missing ${harness} output`);
  const base = path.join(root, "fixture-install-base");
  const target = resolveInstallTarget(base, harness);
  return new Set(
    output.files.map((file) => formatInstalledPath(base, target, file.path))
  );
};

test("root-oriented built-ins resolve actual output files from the selected base", () => {
  const cursor = installedPaths("cursor");
  assert.ok(cursor.has(".cursor-plugin/plugin.json"));
  assert.ok(cursor.has("rules/diff-river.mdc"));
  assert.ok(cursor.has("skills/diff-review/SKILL.md"));
  assert.ok(cursor.has("commands/commit.md"));
  assert.ok(cursor.has("agents/pr-reviewer.md"));
  assert.ok(cursor.has("hooks/hooks.json"));
  assert.ok(cursor.has("mcp.json"));

  const copilot = installedPaths("copilot");
  assert.ok(copilot.has(".github/skills/diff-review/SKILL.md"));
  assert.ok(copilot.has(".github/prompts/commit.prompt.md"));
  assert.ok(copilot.has(".github/agents/pr-reviewer.agent.md"));
  assert.ok(copilot.has(".github/copilot/hooks.json"));
  assert.ok(copilot.has(".github/copilot-instructions.md"));
  assert.ok(copilot.has(".vscode/mcp.json"));

  const windsurf = installedPaths("windsurf");
  assert.ok(windsurf.has("AGENTS.md"));
  assert.ok(windsurf.has(".windsurf/skills/diff-review/SKILL.md"));
  assert.ok(windsurf.has(".windsurf/workflows/commit.md"));
  assert.ok(windsurf.has("mcp_config.json"));

  for (const installed of [...cursor, ...copilot, ...windsurf]) {
    assert.doesNotMatch(
      installed,
      /^\.cursor\/\.cursor\/|^\.github\/copilot\/\.github\/|^\.windsurf\/\.windsurf\//u
    );
  }
});

test("the other nine install roots and contained custom fallback stay stable", () => {
  assert.deepEqual(
    {
      amp: installDirFor("amp"),
      claude: installDirFor("claude"),
      codex: installDirFor("codex"),
      droid: installDirFor("droid"),
      gemini: installDirFor("gemini"),
      hermes: installDirFor("hermes"),
      kiro: installDirFor("kiro"),
      opencode: installDirFor("opencode"),
      pi: installDirFor("pi"),
    },
    {
      amp: ".",
      claude: ".claude",
      codex: ".codex",
      droid: ".factory",
      gemini: ".gemini",
      hermes: ".",
      kiro: ".",
      opencode: ".opencode",
      pi: ".pi",
    }
  );

  const base = path.join(root, "fixture-install-base");
  assert.equal(
    resolveInstallTarget(base, "custom"),
    path.join(base, ".custom")
  );
  assert.throws(() => resolveInstallTarget(base, "/escape"), /unsafe/u);
});
