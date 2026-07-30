import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { scanPlugin } from "../../src/discover/load-plugin.js";
import { ProjectDiscoveryError } from "../../src/discover/manifest.js";

test("loading reports independent authored-module failures together", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-discovery-"));
  try {
    await Promise.all([
      fs.mkdir(path.join(root, "commands")),
      fs.mkdir(path.join(root, "hooks")),
    ]);
    await Promise.all([
      fs.writeFile(
        path.join(root, "commands", "broken.ts"),
        'throw new Error("command boom");\n'
      ),
      fs.writeFile(
        path.join(root, "hooks", "broken.ts"),
        'throw new Error("hook boom");\n'
      ),
    ]);

    await assert.rejects(scanPlugin(root), (error: unknown) => {
      assert.ok(error instanceof ProjectDiscoveryError);
      assert.deepEqual(
        error.diagnostics.map(({ code }) => code),
        ["source/load-failed", "source/load-failed"]
      );
      assert.match(error.message, /command boom/u);
      assert.match(error.message, /hook boom/u);
      return true;
    });
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
