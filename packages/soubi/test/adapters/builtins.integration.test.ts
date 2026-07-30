import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ADAPTERS, HARNESS_DEFINITIONS } from "../../src/adapters.js";
import { compile } from "../../src/compiler/index.js";
import {
  ALL_HARNESSES,
  CAPABILITIES,
  applyOverride,
} from "../../src/core/index.js";
import type { HarnessAdapter, PortablePlugin } from "../../src/core/index.js";
import { scanPlugin } from "../../src/discover/load-plugin.js";

const root = path.dirname(
  fileURLToPath(new URL("../../../../package.json", import.meta.url))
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

test("the built-in registry and capability map cover all twenty-two harnesses", () => {
  assert.deepEqual(
    ADAPTERS.map((adapter) => adapter.id),
    [...ALL_HARNESSES]
  );
  assert.deepEqual(new Set(Object.keys(CAPABILITIES)), new Set(ALL_HARNESSES));
  assert.equal(ALL_HARNESSES.length, 22);
  assert.deepEqual(
    HARNESS_DEFINITIONS.map(({ id }) => id),
    [...ALL_HARNESSES]
  );
  for (const definition of HARNESS_DEFINITIONS) {
    assert.equal(definition.adapter.id, definition.id);
    assert.equal(definition.capabilities.harness, definition.id);
    assert.ok(definition.installDir.length > 0);
  }
  assert.equal(applyOverride("support", "fail"), "support");
  assert.equal(applyOverride("drop", "fail"), "unsupported-hard");
});

test("the canonical plugin builds for every harness without exclusions", () => {
  assert.equal(result.outputs.length, 22);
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
  assert.ok(paths("claude").has("mcp/tools.mjs"));
  assert.doesNotMatch(contents("claude", "mcp/tools.mjs"), /from "soubi"/u);
  const claudeMcp = JSON.parse(contents("claude", ".mcp.json"));
  assert.equal(claudeMcp.mcpServers["diff-river-tools"].command, "node");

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
  assert.ok(paths("cursor").has(".cursor-plugin/plugin.json"));
  assert.ok(paths("cursor").has("rules/diff-river.mdc"));
  assert.ok(paths("cursor").has("skills/diff-review/SKILL.md"));
  assert.ok(paths("cursor").has("commands/commit.md"));
  assert.ok(paths("cursor").has("agents/pr-reviewer.md"));
  assert.ok(paths("cursor").has("hooks/hooks.json"));
  assert.ok(paths("cursor").has("mcp.json"));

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

test("Hermes and Kiro emit native plugins, skills, hooks, agents, and tools", () => {
  const hermesRoot = ".hermes/plugins/diff-river";
  assert.ok(paths("hermes").has(`${hermesRoot}/plugin.yaml`));
  assert.ok(paths("hermes").has(`${hermesRoot}/__init__.py`));
  assert.ok(paths("hermes").has(`${hermesRoot}/skills/diff-review/SKILL.md`));
  assert.ok(paths("hermes").has(`${hermesRoot}/mcp/hermes-tool-runner.mjs`));
  assert.ok(paths("hermes").has(`${hermesRoot}/mcp-servers.yaml`));
  assert.match(
    contents("hermes", `${hermesRoot}/__init__.py`),
    /ctx\.register_tool\(/u
  );
  assert.match(
    contents("hermes", `${hermesRoot}/__init__.py`),
    /ctx\.register_hook\("pre_tool_call"/u
  );
  assert.match(
    contents("hermes", `${hermesRoot}/__init__.py`),
    /ctx\.register_hook\("pre_llm_call"/u
  );
  assert.match(
    contents("hermes", `${hermesRoot}/__init__.py`),
    /ctx\.register_command\("commit"/u
  );

  assert.ok(paths("kiro").has(".kiro/steering/diff-river.md"));
  assert.ok(paths("kiro").has(".kiro/skills/diff-review/SKILL.md"));
  assert.ok(paths("kiro").has(".kiro/prompts/commit.md"));
  assert.ok(paths("kiro").has(".kiro/agents/pr-reviewer.json"));
  assert.ok(paths("kiro").has(".kiro/hooks/diff-river.json"));
  const kiroMcp = JSON.parse(contents("kiro", ".kiro/settings/mcp.json"));
  assert.equal(
    kiroMcp.mcpServers.github.url,
    "https://api.githubcopilot.com/mcp/"
  );
  assert.equal(
    JSON.parse(contents("kiro", ".kiro/hooks/diff-river.json")).version,
    "v1"
  );
  assert.equal(
    "model" in JSON.parse(contents("kiro", ".kiro/agents/pr-reviewer.json")),
    false
  );
});

test("Amp and Factory Droid emit their current extension surfaces", () => {
  assert.ok(paths("amp").has("AGENTS.md"));
  assert.ok(paths("amp").has(".agents/skills/diff-review/SKILL.md"));
  assert.ok(paths("amp").has(".amp/plugins/diff-river.ts"));
  assert.ok(paths("amp").has(".amp/settings.json"));
  const ampPlugin = contents("amp", ".amp/plugins/diff-river.ts");
  assert.match(ampPlugin, /amp\.registerCommand\(/u);
  assert.match(ampPlugin, /amp\.registerTool\(/u);
  assert.match(ampPlugin, /amp\.getBuiltinAgent\("medium"\)/u);
  assert.match(ampPlugin, /amp\.on\("tool\.call"/u);
  const ampSettings = JSON.parse(contents("amp", ".amp/settings.json"));
  assert.equal(
    ampSettings["amp.mcpServers"].github.url,
    "https://api.githubcopilot.com/mcp/"
  );

  assert.ok(paths("droid").has(".factory-plugin/plugin.json"));
  assert.ok(paths("droid").has("skills/diff-review/SKILL.md"));
  assert.ok(paths("droid").has("commands/commit.md"));
  assert.ok(paths("droid").has("droids/pr-reviewer.md"));
  assert.ok(paths("droid").has("hooks/hooks.json"));
  assert.ok(paths("droid").has("mcp.json"));
  const droidManifest = JSON.parse(
    contents("droid", ".factory-plugin/plugin.json")
  );
  assert.equal(droidManifest.name, "diff-river");
  assert.equal(
    JSON.parse(contents("droid", "mcp.json")).mcpServers.github.url,
    "https://api.githubcopilot.com/mcp/"
  );
});

test("OMP, Devin, Kimi, Qoder, and Kilo emit documented extension surfaces", () => {
  const ompManifest = JSON.parse(contents("omp", "package.json"));
  assert.deepEqual(ompManifest.keywords, ["omp-package"]);
  assert.deepEqual(ompManifest.omp.extensions, ["./extension.ts"]);
  assert.match(contents("omp", "extension.ts"), /soubiOmpExtension/u);

  assert.ok(paths("devin").has(".devin-plugin/plugin.json"));
  assert.ok(paths("devin").has("AGENTS.md"));
  assert.ok(paths("devin").has("skills/diff-review/SKILL.md"));
  assert.ok(paths("devin").has("agents/pr-reviewer/AGENT.md"));
  assert.ok(paths("devin").has("hooks.json"));
  assert.ok(paths("devin").has("mcp_config.json"));

  const kimiManifest = JSON.parse(contents("kimi", "kimi.plugin.json"));
  assert.equal(kimiManifest.skills, "./skills/");
  assert.equal(kimiManifest.commands, "./commands/");
  assert.equal(
    kimiManifest.mcpServers.github.url,
    "https://api.githubcopilot.com/mcp/"
  );
  assert.ok(Array.isArray(kimiManifest.hooks));
  assert.ok(paths("kimi").has("skills/agent-pr-reviewer/SKILL.md"));
  assert.ok(paths("kimi").has("commands/commit.md"));

  assert.ok(paths("qoder").has("AGENTS.md"));
  assert.ok(paths("qoder").has(".qoder/skills/diff-review/SKILL.md"));
  assert.ok(paths("qoder").has(".qoder/commands/commit.md"));
  assert.ok(paths("qoder").has(".qoder/agents/pr-reviewer.md"));
  assert.ok(paths("qoder").has(".qoder/settings.json"));
  assert.equal(
    JSON.parse(contents("qoder", ".mcp.json")).mcpServers.github.url,
    "https://api.githubcopilot.com/mcp/"
  );

  assert.ok(paths("kilo").has(".kilo/skills/diff-review/SKILL.md"));
  assert.ok(paths("kilo").has(".kilo/commands/commit.md"));
  assert.ok(paths("kilo").has(".kilo/agents/pr-reviewer.md"));
  assert.ok(paths("kilo").has(".kilo/plugin/diff-river.ts"));
  assert.match(
    contents("kilo", ".kilo/plugin/diff-river.ts"),
    /@kilocode\/plugin/u
  );
  assert.equal(
    JSON.parse(contents("kilo", "kilo.json")).$schema,
    "https://app.kilo.ai/config.json"
  );
});

test("MastraCode, Grok, Antigravity, Maki, and Herdr emit documented plugin surfaces", () => {
  assert.ok(paths("mastracode").has("AGENTS.md"));
  assert.ok(paths("mastracode").has(".mastracode/skills/diff-review/SKILL.md"));
  assert.ok(
    paths("mastracode").has(".mastracode/skills/agent-pr-reviewer/SKILL.md")
  );
  assert.ok(paths("mastracode").has(".mastracode/commands/commit.md"));
  assert.ok(paths("mastracode").has(".mastracode/hooks.json"));
  assert.ok(paths("mastracode").has(".mastracode/mcp.json"));

  const grokRoot = ".grok/plugins/diff-river";
  assert.ok(paths("grok").has(`${grokRoot}/plugin.json`));
  assert.ok(paths("grok").has(`${grokRoot}/skills/diff-review/SKILL.md`));
  assert.ok(paths("grok").has(`${grokRoot}/skills/command-commit/SKILL.md`));
  assert.ok(paths("grok").has(`${grokRoot}/agents/pr-reviewer.md`));
  assert.ok(paths("grok").has(`${grokRoot}/hooks.json`));
  assert.ok(paths("grok").has(`${grokRoot}/.mcp.json`));

  const antigravityRoot = ".agents/plugins/diff-river";
  assert.ok(paths("antigravity").has(`${antigravityRoot}/plugin.json`));
  assert.ok(
    paths("antigravity").has(`${antigravityRoot}/skills/diff-review/SKILL.md`)
  );
  assert.ok(paths("antigravity").has(`${antigravityRoot}/hooks.json`));
  assert.ok(paths("antigravity").has(`${antigravityRoot}/mcp_config.json`));
  assert.ok(paths("antigravity").has(".agents/agents/pr-reviewer.md"));

  assert.ok(paths("maki").has("plugins/diff-river.lua"));
  assert.ok(paths("maki").has("mcp.toml"));
  assert.ok(paths("maki").has("soubi/diff-river/tool-runner.mjs"));
  const makiPlugin = contents("maki", "plugins/diff-river.lua");
  assert.match(makiPlugin, /maki\.api\.register_prompt_hint/u);
  assert.match(makiPlugin, /maki\.api\.register_tool/u);
  assert.match(makiPlugin, /Soubi fallbacks/u);

  const makiHookResult = compile(
    {
      ...plugin,
      agents: [],
      hooks: [
        {
          event: "StopFailure",
          handler: { command: "echo failed", type: "command" },
          id: "report-failure",
          kind: "hook",
        },
      ],
    },
    ADAPTERS,
    { only: ["maki"] }
  );
  const makiHookFile = makiHookResult.outputs[0]?.files.find(
    (file) => file.path === "plugins/diff-river.lua"
  );
  assert.ok(makiHookFile);
  assert.match(
    makiHookFile.contents.toString(),
    /maki\.api\.create_autocmd\("TurnError"/u
  );

  const herdrRoot = ".herdr/plugins/diff-river";
  assert.ok(paths("herdr").has(`${herdrRoot}/herdr-plugin.toml`));
  assert.ok(paths("herdr").has(`${herdrRoot}/index.js`));
  const herdrManifest = contents("herdr", `${herdrRoot}/herdr-plugin.toml`);
  assert.match(herdrManifest, /min_herdr_version = "0\.7\.0"/u);
  assert.match(herdrManifest, /\[\[actions\]\]/u);
});

test("degraded harness features honor strict fallback policy", () => {
  const strictAgents: PortablePlugin = {
    ...plugin,
    agents: plugin.agents.map((agent) => ({
      ...agent,
      onUnsupported: "fail",
    })),
  };
  const agentResult = compile(strictAgents, ADAPTERS, {
    only: ["amp", "hermes"],
  });
  assert.deepEqual(
    agentResult.outputs.map(({ excluded, harness }) => ({
      excluded,
      harness,
    })),
    [
      { excluded: true, harness: "hermes" },
      { excluded: true, harness: "amp" },
    ]
  );

  const strictDroid: PortablePlugin = {
    ...plugin,
    config: {
      ...plugin.config,
      harnessDefaults: {
        ...plugin.config.harnessDefaults,
        droid: { onUnsupported: "fail" },
      },
    },
  };
  const droidResult = compile(strictDroid, ADAPTERS, { only: ["droid"] });
  assert.equal(droidResult.outputs[0]?.excluded, true);
  assert.ok(
    droidResult.failures.some(
      ({ feature, harness }) =>
        feature === "instructions" && harness === "droid"
    )
  );
});

test("unsafe adapter output excludes only that target", () => {
  const unsafe: HarnessAdapter = {
    displayName: "Unsafe Claude",
    emit: () => ({
      failures: [],
      files: [{ contents: "escape", path: "../escape" }],
      warnings: [],
    }),
    id: "claude",
  };
  const safe: HarnessAdapter = {
    displayName: "Safe Codex",
    emit: () => ({
      failures: [],
      files: [{ contents: "safe", path: "safe.txt" }],
      warnings: [],
    }),
    id: "codex",
  };

  const compiled = compile(plugin, [unsafe, safe]);
  const unsafeOutput = compiled.outputs.find(
    ({ harness }) => harness === "claude"
  );
  const safeOutput = compiled.outputs.find(
    ({ harness }) => harness === "codex"
  );
  assert.ok(unsafeOutput);
  assert.equal(unsafeOutput.excluded, true);
  assert.deepEqual(unsafeOutput.files, []);
  assert.match(unsafeOutput.failures[0]?.message ?? "", /\.\.\/escape/u);
  assert.ok(safeOutput);
  assert.equal(safeOutput.excluded, false);
  assert.deepEqual(
    safeOutput.files.map((file) => file.path),
    ["safe.txt"]
  );
});

test("duplicate normalized adapter paths exclude only that target", () => {
  const duplicate: HarnessAdapter = {
    displayName: "Duplicate Claude",
    emit: () => ({
      failures: [],
      files: [
        { contents: "first", path: "same/file.txt" },
        { contents: "second", path: "same\\file.txt" },
      ],
      warnings: [],
    }),
    id: "claude",
  };
  const safe: HarnessAdapter = {
    displayName: "Safe Codex",
    emit: () => ({
      failures: [],
      files: [{ contents: "safe", path: "safe.txt" }],
      warnings: [],
    }),
    id: "codex",
  };

  const compiled = compile(plugin, [duplicate, safe]);
  const duplicateOutput = compiled.outputs.find(
    ({ harness }) => harness === "claude"
  );
  const safeOutput = compiled.outputs.find(
    ({ harness }) => harness === "codex"
  );

  assert.ok(duplicateOutput);
  assert.equal(duplicateOutput.excluded, true);
  assert.deepEqual(duplicateOutput.files, []);
  assert.match(
    duplicateOutput.failures[0]?.message ?? "",
    /duplicate artifact path "same\/file\.txt"/u
  );
  assert.ok(safeOutput);
  assert.equal(safeOutput.excluded, false);
});
