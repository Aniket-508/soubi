import assert from "node:assert/strict";
import { test } from "node:test";

import { compile } from "../../src/compiler/index.js";
import type {
  HarnessAdapter,
  HarnessId,
  PortablePlugin,
} from "../../src/core/index.js";

const plugin: PortablePlugin = {
  agents: [],
  assets: [],
  commands: [],
  config: { id: "compiler-unit" },
  hooks: [],
  mcpServers: [],
  rootDir: "/plugin",
  skills: [],
  tools: [],
};

const adapter = (
  id: HarnessId,
  files: { contents: string; path: string }[]
): HarnessAdapter => ({
  displayName: id,
  emit: () => ({ failures: [], files, warnings: [] }),
  id,
});

test("compiler excludes only an adapter with an unsafe output path", () => {
  const result = compile(plugin, [
    adapter("claude", [{ contents: "escape", path: "../escape" }]),
    adapter("codex", [{ contents: "safe", path: "safe.txt" }]),
  ]);

  assert.equal(result.outputs[0]?.excluded, true);
  assert.deepEqual(result.outputs[0]?.files, []);
  assert.equal(result.outputs[1]?.excluded, false);
});

test("compiler rejects duplicate paths after portable normalization", () => {
  const result = compile(plugin, [
    adapter("claude", [
      { contents: "first", path: "same/file.txt" },
      { contents: "second", path: "same\\file.txt" },
    ]),
  ]);

  assert.equal(result.outputs[0]?.excluded, true);
  assert.match(
    result.failures[0]?.message ?? "",
    /duplicate artifact path "same\/file\.txt"/u
  );
});

test("compiler adds files only to their configured harness", () => {
  const scopedPlugin: PortablePlugin = {
    ...plugin,
    config: {
      harnessDefaults: {
        codex: {
          files: [
            {
              contents: Buffer.from("codex-only"),
              executable: true,
              path: "assets/codex-only.bin",
            },
          ],
        },
      },
      id: "compiler-unit",
    },
  };
  const result = compile(scopedPlugin, [
    adapter("claude", [{ contents: "claude", path: "plugin.json" }]),
    adapter("codex", [{ contents: "codex", path: "plugin.json" }]),
  ]);

  assert.deepEqual(
    result.outputs[0]?.files.map(({ path }) => path),
    ["plugin.json"]
  );
  assert.deepEqual(
    result.outputs[1]?.files.map(({ executable, path }) => ({
      executable,
      path,
    })),
    [
      { executable: undefined, path: "plugin.json" },
      { executable: true, path: "assets/codex-only.bin" },
    ]
  );
});
