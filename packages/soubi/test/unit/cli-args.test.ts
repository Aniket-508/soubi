import assert from "node:assert/strict";
import { test } from "node:test";

import { parseArgs } from "../../src/cli/args.js";

test("CLI argument parsing separates commands, options, and positionals", () => {
  assert.deepEqual(
    parseArgs([
      "build",
      "github:owner/repo",
      "--harness",
      "claude,codex",
      "--strict",
    ]),
    {
      command: "build",
      options: { harness: "claude,codex", strict: true },
      positionals: ["github:owner/repo"],
    }
  );
  assert.deepEqual(parseArgs(["--help"]), {
    command: "help",
    options: { help: true },
    positionals: [],
  });
});
