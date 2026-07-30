import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ADAPTER_BY_ID } from "../../src/adapters.js";
import { compile } from "../../src/compiler/index.js";
import { parseFrontmatter } from "../../src/core/index.js";
import { scanPlugin } from "../../src/discover/load-plugin.js";
import type { HarnessId, OutputFile } from "../src/core/index.js";

const root = path.dirname(
  fileURLToPath(new URL("../../../../package.json", import.meta.url))
);

const read = (filePath: string): Promise<string> => readFile(filePath, "utf-8");

const buildExample = async (
  name: string
): Promise<Map<HarnessId, Map<string, OutputFile>>> => {
  const plugin = await scanPlugin(path.join(root, "examples", name));
  const result = compile(plugin, [ADAPTER_BY_ID.claude, ADAPTER_BY_ID.cursor], {
    only: ["claude", "cursor"],
  });
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.warnings, []);
  return new Map(
    result.outputs.map((output) => [
      output.harness,
      new Map(output.files.map((file) => [file.path, file])),
    ])
  );
};

const file = (
  outputs: Map<HarnessId, Map<string, OutputFile>>,
  harness: HarnessId,
  filePath: string
): OutputFile => {
  const found = outputs.get(harness)?.get(filePath);
  assert.ok(found, `missing ${harness}:${filePath}`);
  return found;
};

const assertPaths = (
  outputs: Map<HarnessId, Map<string, OutputFile>>,
  harness: HarnessId,
  expected: string[]
): void => {
  assert.deepEqual(
    [...(outputs.get(harness)?.keys() ?? [])].toSorted(),
    [...expected].toSorted()
  );
};

const assertJson = async (
  actual: OutputFile,
  expectedPath: string
): Promise<void> => {
  assert.deepEqual(
    JSON.parse(actual.contents.toString()),
    JSON.parse(await read(expectedPath))
  );
};

const assertMarkdown = async (
  actual: OutputFile,
  expectedPath: string
): Promise<void> => {
  const generated = parseFrontmatter(actual.contents.toString());
  const upstream = parseFrontmatter(await read(expectedPath));
  assert.deepEqual(generated.frontmatter, upstream.frontmatter);
  assert.equal(generated.body.trim(), upstream.body.trim());
};

test("Shopify Dev MCP matches its pinned Claude and Cursor marketplace artifacts", async () => {
  const example = path.join(root, "examples", "shopify-dev-mcp");
  const outputs = await buildExample("shopify-dev-mcp");
  const paths = [".mcp.json", "assets/shopify_glyph.svg"];

  assertPaths(outputs, "claude", [".claude-plugin/plugin.json", ...paths]);
  assertPaths(outputs, "cursor", [".cursor-plugin/plugin.json", ...paths]);
  await assertJson(
    file(outputs, "claude", ".claude-plugin/plugin.json"),
    path.join(example, "upstream", "claude-plugin.json")
  );
  await assertJson(
    file(outputs, "cursor", ".cursor-plugin/plugin.json"),
    path.join(example, "upstream", "cursor-plugin.json")
  );
  const logo = await readFile(
    path.join(example, "assets", "shopify_glyph.svg")
  );
  await Promise.all(
    (["claude", "cursor"] as const).map(async (harness) => {
      await assertJson(
        file(outputs, harness, ".mcp.json"),
        path.join(example, "upstream", "mcp.json")
      );
      assert.deepEqual(
        file(outputs, harness, "assets/shopify_glyph.svg").contents,
        logo
      );
    })
  );
});

test("Lumen matches its pinned Claude and Cursor marketplace artifacts", async () => {
  const example = path.join(root, "examples", "lumen-semantic-search");
  const outputs = await buildExample("lumen-semantic-search");
  const shared = [
    ".release-please-manifest.json",
    "scripts/run",
    "scripts/run.cmd",
    "skills/doctor/SKILL.md",
    "skills/reindex/SKILL.md",
  ];

  assertPaths(outputs, "claude", [
    ".claude-plugin/plugin.json",
    "hooks/hooks.json",
    ...shared,
  ]);
  assertPaths(outputs, "cursor", [
    ".cursor-plugin/plugin.json",
    ".cursor/mcp.json",
    "hooks/hooks-cursor.json",
    ...shared,
  ]);
  await assertJson(
    file(outputs, "claude", ".claude-plugin/plugin.json"),
    path.join(example, "upstream", "claude-plugin.json")
  );
  await assertJson(
    file(outputs, "claude", "hooks/hooks.json"),
    path.join(example, "upstream", "claude-hooks.json")
  );
  await assertJson(
    file(outputs, "cursor", ".cursor-plugin/plugin.json"),
    path.join(example, "upstream", "cursor-plugin.json")
  );
  await assertJson(
    file(outputs, "cursor", "hooks/hooks-cursor.json"),
    path.join(example, "upstream", "cursor-hooks.json")
  );
  await assertJson(
    file(outputs, "cursor", ".cursor/mcp.json"),
    path.join(example, "upstream", "cursor-mcp.json")
  );

  const skills = ["doctor", "reindex"];
  const artifacts = [
    ".release-please-manifest.json",
    "scripts/run",
    "scripts/run.cmd",
  ];
  const artifactContents = new Map(
    await Promise.all(
      artifacts.map(async (artifact) => [
        artifact,
        await readFile(path.join(example, artifact)),
      ])
    )
  );
  await Promise.all(
    (["claude", "cursor"] as const).map(async (harness) => {
      await Promise.all(
        skills.map((skill) =>
          assertMarkdown(
            file(outputs, harness, `skills/${skill}/SKILL.md`),
            path.join(example, "skills", skill, "SKILL.md")
          )
        )
      );
      for (const artifact of artifacts) {
        assert.deepEqual(
          file(outputs, harness, artifact).contents,
          artifactContents.get(artifact)
        );
      }
      assert.equal(file(outputs, harness, "scripts/run").executable, true);
    })
  );
});
