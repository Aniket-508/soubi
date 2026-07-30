import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { ADAPTER_BY_ID } from "../../src/adapters.js";
import { compile } from "../../src/compiler/index.js";
import { scanPlugin } from "../../src/discover/load-plugin.js";
import { writeFiles } from "../../src/io.js";

test("generated tools execute as self-contained Node ESM", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-tools-"));
  const outputRoot = path.join(root, "output");
  try {
    await fs.writeFile(
      path.join(root, "tools.ts"),
      `export default [{
        kind: "tool",
        name: "sum",
        description: "Add two numbers",
        inputSchema: { type: "object" },
        execute: ({ a, b }) => Number(a) + Number(b),
      }];\n`
    );
    const plugin = await scanPlugin(root);
    const result = compile(plugin, [ADAPTER_BY_ID.claude]);
    const [output] = result.outputs;
    assert.ok(output);
    assert.equal(output.excluded, false);
    await writeFiles(outputRoot, output.files);

    const child = spawn(process.execPath, [
      path.join(outputRoot, "mcp", "tools-server.mjs"),
    ]);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdin.end(
      `${JSON.stringify({
        id: 1,
        jsonrpc: "2.0",
        method: "tools/call",
        params: { arguments: { a: 2, b: 3 }, name: "sum" },
      })}\n`
    );
    const [code] = (await once(child, "close")) as [number];

    assert.equal(code, 0, stderr);
    const response = JSON.parse(stdout.trim()) as {
      result: { content: { text: string }[] };
    };
    assert.equal(response.result.content[0]?.text, "5");
    assert.doesNotMatch(
      await fs.readFile(path.join(outputRoot, ".mcp.json"), "utf-8"),
      /npx|tsx/u
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
