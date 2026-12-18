import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseFrontmatter,
  serializeFrontmatter,
} from "../../src/core/index.js";

test("frontmatter string serialization round-trips quotes and escapes", () => {
  const frontmatter = {
    apostrophe: "Matt's skills",
    description: 'Use when the user says "diagnose" or "debug this".',
    multiline: "first line\nsecond line",
    path: String.raw`C:\skills\tdd`,
  };
  const source = `---\n${serializeFrontmatter(frontmatter)}\n---\nbody`;

  assert.deepEqual(parseFrontmatter(source), {
    body: "body",
    frontmatter,
  });
});
