import assert from "node:assert/strict";
import { test } from "node:test";

import { discoverPlugin } from "../../src/discover/discover-plugin.js";
import { createMemoryProjectSource } from "../../src/discover/memory-project-source.js";
import type { ProjectSource } from "../../src/discover/project-source.js";

test("discovery classifies a plugin without importing authored modules", async () => {
  const source = createMemoryProjectSource([
    "plugin.config.ts",
    "AGENTS.md",
    "commands/commit.ts",
    "agents/reviewer.md",
    "hooks/pre-tool.ts",
    "skills/review/SKILL.md",
    "tools.ts",
    "mcp.ts",
    "assets/logo.svg",
  ]);

  const result = await discoverPlugin(source, "/");

  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.manifest?.kind, "soubi/source-manifest");
  assert.equal(result.manifest?.version, 1);
  assert.equal(result.manifest?.config?.relativePath, "plugin.config.ts");
  assert.equal(result.manifest?.instructions?.relativePath, "AGENTS.md");
  assert.deepEqual(
    result.manifest?.skills.map(({ relativePath }) => relativePath),
    ["skills/review/SKILL.md"]
  );
  assert.deepEqual(
    result.manifest?.commands.map(({ relativePath }) => relativePath),
    ["commands/commit.ts"]
  );
  assert.equal(result.manifest?.assets?.relativePath, "assets");
});

test("discovery reports ambiguous singleton sources with stable diagnostics", async () => {
  const source = createMemoryProjectSource([
    "plugin.config.ts",
    "plugin.config.mts",
    "AGENTS.md",
    "CLAUDE.md",
  ]);

  const result = await discoverPlugin(source, "/");

  assert.deepEqual(
    result.diagnostics.map(({ code, severity }) => ({ code, severity })),
    [
      { code: "source/duplicate-entry", severity: "error" },
      { code: "source/duplicate-entry", severity: "error" },
    ]
  );
  assert.match(result.diagnostics[0]?.message ?? "", /plugin\.config/u);
  assert.match(result.diagnostics[1]?.message ?? "", /AGENTS\.md/u);
});

test("discovery reports nested directory read failures as diagnostics", async () => {
  const source: ProjectSource = {
    exists: (sourcePath) =>
      Promise.resolve(sourcePath === "/" || sourcePath === "/commands"),
    readDirectory: (sourcePath) => {
      if (sourcePath === "/commands") {
        return Promise.reject(new Error("permission denied"));
      }
      return Promise.resolve([{ kind: "directory", name: "commands" }]);
    },
  };

  const result = await discoverPlugin(source, "/");

  assert.deepEqual(result.diagnostics, [
    {
      code: "source/read-failed",
      message:
        "cannot read command source directory /commands: permission denied",
      severity: "error",
      sourcePath: "/commands",
    },
  ]);
});
