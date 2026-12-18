import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ADAPTER_BY_ID, ADAPTERS } from "../../src/adapters.js";
import { compile } from "../../src/compiler/index.js";
import { parseFrontmatter } from "../../src/core/index.js";
import type { HarnessId, OutputFile } from "../../src/core/index.js";
import { scanPlugin } from "../../src/discover/load-plugin.js";

const root = path.dirname(
  fileURLToPath(new URL("../../../../package.json", import.meta.url))
);

const read = (filePath: string): Promise<string> => readFile(filePath, "utf-8");

interface TreeFile {
  contents: Buffer;
  executable: boolean;
  relativePath: string;
}

const readTree = async (
  rootDir: string,
  current = rootDir
): Promise<TreeFile[]> => {
  const entries = await readdir(current, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry): Promise<TreeFile[]> => {
      const absolutePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        return readTree(rootDir, absolutePath);
      }
      if (!entry.isFile()) {
        return [];
      }
      const [contents, metadata] = await Promise.all([
        readFile(absolutePath),
        stat(absolutePath),
      ]);
      return [
        {
          contents,
          executable: Array.from(
            metadata.mode.toString(8).slice(-3),
            Number
          ).some((digit) => digit % 2 === 1),
          relativePath: path
            .relative(rootDir, absolutePath)
            .split(path.sep)
            .join(path.posix.sep),
        },
      ];
    })
  );
  return files.flat();
};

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

test("Linear matches its pinned Claude, Codex, and Cursor marketplace artifacts", async () => {
  const example = path.join(root, "examples", "linear-marketplace");
  const plugin = await scanPlugin(example);
  const harnesses = ["claude", "codex", "cursor"] as const;
  const result = compile(
    plugin,
    harnesses.map((harness) => ADAPTER_BY_ID[harness]),
    { only: [...harnesses] }
  );

  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(
    result.outputs.map(({ harness }) => harness),
    [...harnesses]
  );
  const expectedByHarness = new Map(
    await Promise.all(
      harnesses.map(
        async (harness) =>
          [
            harness,
            await readTree(path.join(example, "upstream", harness)),
          ] as const
      )
    )
  );

  for (const harness of harnesses) {
    const output = result.outputs.find((item) => item.harness === harness);
    assert.ok(output);
    const actual = new Map(output.files.map((item) => [item.path, item]));
    const expected = expectedByHarness.get(harness) ?? [];

    assert.deepEqual(
      [...actual.keys()].toSorted(),
      expected.map(({ relativePath }) => relativePath).toSorted()
    );

    for (const upstream of expected) {
      const generated = actual.get(upstream.relativePath);
      assert.ok(generated, `${harness} omitted ${upstream.relativePath}`);
      if (upstream.relativePath.endsWith(".json")) {
        assert.deepEqual(
          JSON.parse(generated.contents.toString()),
          JSON.parse(upstream.contents.toString())
        );
      } else {
        assert.deepEqual(
          Buffer.isBuffer(generated.contents)
            ? generated.contents
            : Buffer.from(generated.contents),
          upstream.contents
        );
      }
      assert.equal(Boolean(generated.executable), upstream.executable);
    }
  }
});

test("Matt Pocock's Claude marketplace artifact matches upstream and its skills compile without loss", async () => {
  const example = path.join(root, "examples", "mattpocock-skills");
  const plugin = await scanPlugin(example);
  const upstreamManifest = JSON.parse(
    await read(path.join(example, "upstream", "claude-plugin.json"))
  ) as { skills: string[]; version: string };
  const skillNames = upstreamManifest.skills.map((skillPath) =>
    path.posix.basename(skillPath)
  );
  const claudeSkillPaths = new Map(
    upstreamManifest.skills.map((skillPath) => [
      path.posix.basename(skillPath),
      skillPath.replace(/^\.\//u, ""),
    ])
  );

  assert.equal(plugin.config.version, upstreamManifest.version);
  assert.deepEqual(
    plugin.skills.map(({ name }) => name).toSorted(),
    skillNames.toSorted()
  );

  const result = compile(plugin, ADAPTERS);
  const license = await readFile(path.join(example, "LICENSE"));
  const sourceFiles = new Map(
    await Promise.all(
      skillNames.map(async (skillName) => [
        skillName,
        await readTree(path.join(example, "skills", skillName)),
      ])
    )
  );

  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.outputs.length, plugin.config.harnesses?.length);

  const claude = result.outputs.find(({ harness }) => harness === "claude");
  assert.ok(claude);
  const claudeFiles = new Map(
    claude.files.map((outputFile) => [outputFile.path, outputFile])
  );
  const claudePlugin = claudeFiles.get(".claude-plugin/plugin.json");
  const claudeMarketplace = claudeFiles.get(".claude-plugin/marketplace.json");
  assert.ok(claudePlugin);
  assert.ok(claudeMarketplace);
  await assertJson(
    claudePlugin,
    path.join(example, "upstream", "claude-plugin.json")
  );
  await assertJson(
    claudeMarketplace,
    path.join(example, "upstream", "claude-marketplace.json")
  );
  assert.equal(
    claudePlugin.contents.toString(),
    await read(path.join(example, "upstream", "claude-plugin.json"))
  );
  assert.equal(
    claudeMarketplace.contents.toString(),
    await read(path.join(example, "upstream", "claude-marketplace.json"))
  );

  const expectedClaudePaths = [
    ".claude-plugin/plugin.json",
    ".claude-plugin/marketplace.json",
    "LICENSE",
    ...skillNames.flatMap((skillName) =>
      (sourceFiles.get(skillName) ?? []).map(
        ({ relativePath }) =>
          `${claudeSkillPaths.get(skillName)}/${relativePath}`
      )
    ),
  ];
  assert.deepEqual(
    [...claudeFiles.keys()].toSorted(),
    expectedClaudePaths.toSorted()
  );

  for (const output of result.outputs) {
    const files = new Map(
      output.files.map((outputFile) => [outputFile.path, outputFile])
    );
    const paths = new Set(files.keys());
    const licensePath = [...paths].find((filePath) =>
      filePath.endsWith("LICENSE")
    );
    assert.ok(licensePath, `${output.harness} omitted the MIT notice`);
    assert.deepEqual(files.get(licensePath)?.contents, license);
    for (const skillName of skillNames) {
      for (const sourceFile of sourceFiles.get(skillName) ?? []) {
        const skillPath =
          output.harness === "claude"
            ? claudeSkillPaths.get(skillName)
            : `skills/${skillName}`;
        const suffix = `${skillPath}/${sourceFile.relativePath}`;
        const emittedPath = [...paths].find((filePath) =>
          filePath.endsWith(suffix)
        );
        assert.ok(emittedPath, `${output.harness} omitted ${suffix}`);
        const emitted = files.get(emittedPath);
        assert.ok(emitted);
        if (output.harness === "claude") {
          assert.deepEqual(
            Buffer.isBuffer(emitted.contents)
              ? emitted.contents
              : Buffer.from(emitted.contents),
            sourceFile.contents
          );
        } else if (sourceFile.relativePath === "SKILL.md") {
          const actual = parseFrontmatter(emitted.contents.toString());
          const expected = parseFrontmatter(sourceFile.contents.toString());
          assert.deepEqual(actual.frontmatter, expected.frontmatter);
          assert.equal(actual.body.trim(), expected.body.trim());
        } else {
          assert.deepEqual(emitted.contents, sourceFile.contents);
        }
        assert.equal(Boolean(emitted.executable), sourceFile.executable);
      }
    }
  }
});
