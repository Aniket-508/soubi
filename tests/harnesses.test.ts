import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { compile } from "@soubi/compiler";
import {
  ALL_HARNESSES,
  CAPABILITIES,
  applyOverride,
  scanPlugin,
} from "@soubi/core";

import { ADAPTERS } from "../packages/cli/src/adapters.js";

const root = path.dirname(
  fileURLToPath(new URL("../package.json", import.meta.url))
);
const plugin = await scanPlugin(path.join(root, "examples", "diff-river"));
const result = compile(plugin, ADAPTERS);

const output = (harness: (typeof ALL_HARNESSES)[number]) => {
  const found = result.outputs.find((item) => item.harness === harness);
  assert.ok(found, `missing ${harness} output`);
  return found;
};

const paths = (harness: (typeof ALL_HARNESSES)[number]) =>
  new Set(output(harness).files.map((file) => file.path));

const contents = (
  harness: (typeof ALL_HARNESSES)[number],
  filePath: string
): string => {
  const file = output(harness).files.find((item) => item.path === filePath);
  assert.ok(file, `missing ${harness}:${filePath}`);
  return file.contents.toString();
};

test("the built-in registry and capability map cover all eight harnesses", () => {
  assert.deepEqual(
    ADAPTERS.map((adapter) => adapter.id),
    [...ALL_HARNESSES]
  );
  assert.deepEqual(new Set(Object.keys(CAPABILITIES)), new Set(ALL_HARNESSES));
  assert.equal(ALL_HARNESSES.length, 8);
  assert.equal(applyOverride("support", "fail"), "support");
  assert.equal(applyOverride("drop", "fail"), "unsupported-hard");
});

test("the canonical plugin builds for every harness without exclusions", () => {
  assert.equal(result.outputs.length, 8);
  assert.deepEqual(
    result.outputs.filter((item) => item.excluded).map((item) => item.harness),
    []
  );

  for (const harness of ALL_HARNESSES) {
    const emitted = output(harness).files;
    assert.ok(emitted.length > 0, `${harness} emitted no files`);
    assert.equal(
      new Set(emitted.map((file) => file.path)).size,
      emitted.length,
      `${harness} emitted duplicate paths`
    );
    for (const file of emitted) {
      assert.equal(path.isAbsolute(file.path), false);
      assert.equal(file.path.split("/").includes(".."), false);
      assert.ok(file.contents.length > 0, `${harness}:${file.path} is empty`);
    }
  }
});

test("Claude and Codex use their current native plugin layouts", () => {
  assert.ok(paths("claude").has(".claude-plugin/plugin.json"));
  assert.ok(paths("claude").has("CLAUDE.md"));
  assert.ok(paths("claude").has("hooks/hooks.json"));
  assert.ok(paths("claude").has(".mcp.json"));
  assert.match(
    contents("claude", "mcp/tools.ts"),
    /from "\.\/_soubi_runtime\.mjs"/u
  );
  assert.doesNotMatch(contents("claude", "mcp/tools.ts"), /from "soubi"/u);

  assert.ok(paths("codex").has(".codex-plugin/plugin.json"));
  assert.ok(paths("codex").has("skills/diff-review/SKILL.md"));
  assert.ok(paths("codex").has("agents/pr-reviewer.toml"));
  assert.ok(paths("codex").has("hooks/hooks.json"));
  assert.ok(paths("codex").has(".mcp.json"));

  const manifest = JSON.parse(contents("codex", ".codex-plugin/plugin.json"));
  assert.equal(manifest.skills, "./skills/");
  assert.equal(manifest.mcpServers, "./.mcp.json");
  assert.match(
    contents("codex", "agents/pr-reviewer.toml"),
    /developer_instructions = """/u
  );
});

test("Gemini and Copilot emit native manifests, hooks, and MCP shapes", () => {
  const gemini = JSON.parse(contents("gemini", "gemini-extension.json"));
  assert.equal(gemini.contextFileName, "GEMINI.md");
  assert.equal(
    gemini.mcpServers.github.httpUrl,
    "https://api.githubcopilot.com/mcp/"
  );
  assert.ok(paths("gemini").has("commands/commit.toml"));
  assert.ok(paths("gemini").has("agents/pr-reviewer.md"));
  assert.ok(paths("gemini").has("hooks/hooks.json"));

  assert.ok(paths("copilot").has(".github/copilot-instructions.md"));
  assert.ok(paths("copilot").has(".github/skills/diff-review/SKILL.md"));
  assert.ok(paths("copilot").has(".github/prompts/commit.prompt.md"));
  assert.ok(paths("copilot").has(".github/agents/pr-reviewer.agent.md"));
  const copilotMcp = JSON.parse(contents("copilot", ".vscode/mcp.json"));
  assert.equal(copilotMcp.servers.github.type, "http");
  assert.equal(
    JSON.parse(contents("copilot", ".github/copilot/hooks.json")).version,
    1
  );
});

test("Cursor, Windsurf, Pi, and OpenCode emit their native extension surfaces", () => {
  assert.ok(paths("cursor").has("AGENTS.md"));
  assert.ok(paths("cursor").has(".cursor/commands/commit.md"));
  assert.ok(paths("cursor").has(".cursor/mcp.json"));
  assert.equal(
    [...paths("cursor")].some((filePath) => filePath.includes("/skills/")),
    false
  );

  assert.ok(paths("windsurf").has(".windsurf/skills/diff-review/SKILL.md"));
  assert.ok(paths("windsurf").has(".windsurf/workflows/commit.md"));
  const windsurfMcp = JSON.parse(contents("windsurf", "mcp_config.json"));
  assert.equal(
    windsurfMcp.mcpServers.github.serverUrl,
    "https://api.githubcopilot.com/mcp/"
  );

  const piManifest = JSON.parse(contents("pi", "package.json"));
  assert.deepEqual(piManifest.keywords, ["pi-package"]);
  assert.deepEqual(piManifest.pi.extensions, ["./extension.ts"]);
  assert.match(contents("pi", "extension.ts"), /pi\.registerTool/u);
  assert.match(contents("pi", "extension.ts"), /pi\.on\("tool_call"/u);

  assert.ok(paths("opencode").has("skills/diff-review/SKILL.md"));
  assert.ok(paths("opencode").has("commands/commit.md"));
  assert.ok(paths("opencode").has("agents/pr-reviewer.md"));
  assert.ok(paths("opencode").has("plugin/diff-river.ts"));
});
