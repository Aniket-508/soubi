/* eslint-disable @typescript-eslint/no-non-null-assertion, no-await-in-loop, no-bitwise, require-unicode-regexp, sort-keys, unicorn/no-await-expression-member */
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { managedInstructions } from "../../src/core/emission.js";
import { installPlugin, uninstallPlugin } from "../../src/install/index.js";

const json = (server: unknown): string =>
  `${JSON.stringify({ "amp.mcpServers": { server } })}\n`;
const target = (
  root: string,
  contents: string,
  rel = "thing.txt",
  executable = false
) => [
  {
    dir: root,
    displayName: "Amp",
    files: [
      { contents, path: rel, ...(executable ? { executable: true } : {}) },
    ],
    harness: "amp" as const,
  },
];
const read = (file: string): Promise<string> => fs.readFile(file, "utf-8");

test("ownership table: plain files, sharing, edits, conflicts, and preflight", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, "thing.txt");
  try {
    // 1 absent plain create/remove; 2 identical preexisting is retained.
    await installPlugin(root, "one", target(root, "one\n"));
    assert.equal(await read(file), "one\n");
    assert.equal((await uninstallPlugin(root, "one"))[0]?.removed, 1);
    await fs.writeFile(file, "one\n");
    await installPlugin(root, "one", target(root, "one\n"));
    assert.equal((await uninstallPlugin(root, "one"))[0]?.preserved, 1);
    assert.equal(await read(file), "one\n");

    // 3/5 different content and executable mode conflict without mutation.
    await assert.rejects(
      installPlugin(root, "one", target(root, "two\n")),
      /conflicts/u
    );
    assert.equal(await read(file), "one\n");
    await installPlugin(root, "one", target(root, "one\n", "thing.txt", true));
    await assert.rejects(
      installPlugin(root, "two", target(root, "one\n", "thing.txt", false)),
      /executable/u
    );
    await uninstallPlugin(root, "one");
    await fs.rm(file, { force: true });

    // 4 identical plugin content is shared until the last plugin leaves.
    await installPlugin(root, "one", target(root, "shared\n"));
    await installPlugin(root, "two", target(root, "shared\n"));
    await uninstallPlugin(root, "one");
    assert.equal(await read(file), "shared\n");
    await uninstallPlugin(root, "two");
    await assert.rejects(read(file));

    // 6 user edit blocks reinstall and is preserved by uninstall.
    await installPlugin(root, "one", target(root, "owned\n"));
    await fs.writeFile(file, "edited\n");
    await assert.rejects(
      installPlugin(root, "one", target(root, "owned\n")),
      /modified/u
    );
    assert.equal((await uninstallPlugin(root, "one"))[0]?.preserved, 1);
    assert.equal(await read(file), "edited\n");

    // 15 a later target conflict leaves an otherwise-writable earlier target absent.
    await fs.rm(file, { force: true });
    const other = path.join(root, "other.txt");
    await fs.writeFile(other, "user\n");
    await assert.rejects(
      installPlugin(root, "one", [
        ...target(root, "first\n", "first.txt"),
        {
          ...target(root, "later\n", "other.txt")[0]!,
          displayName: "Kiro",
          harness: "kiro" as const,
        },
      ]),
      /conflicts/u
    );
    await assert.rejects(read(path.join(root, "first.txt")));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: managed blocks preserve surrounding and other plugins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, "AGENTS.md");
  try {
    await fs.writeFile(file, "before\n");
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "one"), "AGENTS.md")
    );
    await installPlugin(
      root,
      "two",
      target(root, managedInstructions("two", "two"), "AGENTS.md")
    );
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "one changed"), "AGENTS.md")
    );
    await uninstallPlugin(root, "one");
    const after = await read(file);
    assert.match(after, /before/);
    assert.match(after, /soubi:two/);
    assert.doesNotMatch(after, /soubi:one/);
    // 8 duplicate/incomplete markers fail closed.
    await fs.writeFile(
      file,
      `${after}<!-- soubi:one START (managed — edit the plugin source, not this file) -->`
    );
    await assert.rejects(
      installPlugin(
        root,
        "one",
        target(root, managedInstructions("one", "x"), "AGENTS.md")
      ),
      /markers/u
    );
    await uninstallPlugin(root, "two");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("Cursor and Windsurf plugin blocks coexist at their shared repository root", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const agents = path.join(root, "AGENTS.md");
  try {
    await fs.writeFile(agents, "before\n");
    await installPlugin(root, "cursor-plugin", [
      {
        dir: root,
        displayName: "Cursor",
        files: [
          {
            contents: managedInstructions("cursor-plugin", "cursor"),
            path: "AGENTS.md",
          },
        ],
        harness: "cursor",
      },
    ]);
    await installPlugin(root, "windsurf-plugin", [
      {
        dir: root,
        displayName: "Windsurf",
        files: [
          {
            contents: managedInstructions("windsurf-plugin", "windsurf"),
            path: "AGENTS.md",
          },
        ],
        harness: "windsurf",
      },
    ]);
    assert.match(await read(agents), /soubi:cursor-plugin/u);
    assert.match(await read(agents), /soubi:windsurf-plugin/u);

    await uninstallPlugin(root, "cursor-plugin");
    const afterCursor = await read(agents);
    assert.match(afterCursor, /^before\n/u);
    assert.doesNotMatch(afterCursor, /soubi:cursor-plugin/u);
    assert.match(afterCursor, /soubi:windsurf-plugin/u);

    await uninstallPlugin(root, "windsurf-plugin");
    assert.equal(await read(agents), "before\n");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("selected harnesses preflight and coalesce shared destinations as one batch", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const shared = path.join(root, "shared.txt");
  const agents = path.join(root, "AGENTS.md");
  const first = path.join(root, "first.txt");
  const manifest = path.join(root, ".soubi", "manifest.json");
  const batch = (contents: string) => [
    {
      dir: root,
      displayName: "Cursor",
      files: [{ contents, path: "shared.txt" }],
      harness: "cursor" as const,
    },
    {
      dir: root,
      displayName: "Windsurf",
      files: [{ contents, path: "shared.txt" }],
      harness: "windsurf" as const,
    },
  ];
  try {
    await installPlugin(root, "one", batch("shared\n"));
    assert.equal(await read(shared), "shared\n");
    const installed = JSON.parse(await read(manifest)) as {
      plugins: { one: { targets: unknown[] } };
    };
    assert.equal(installed.plugins.one.targets.length, 2);
    await uninstallPlugin(root, "one");
    await assert.rejects(read(shared));

    const managed = managedInstructions("one", "cursor");
    const beforeConflictManifest = await read(manifest);
    await assert.rejects(
      installPlugin(root, "one", [
        {
          dir: root,
          displayName: "Cursor",
          files: [
            { contents: "first\n", path: "first.txt" },
            { contents: managed, path: "AGENTS.md" },
          ],
          harness: "cursor",
        },
        {
          dir: root,
          displayName: "Windsurf",
          files: [
            {
              contents: managedInstructions("one", "windsurf"),
              path: "AGENTS.md",
            },
          ],
          harness: "windsurf",
        },
      ]),
      /divergent managed blocks/u
    );
    await assert.rejects(read(first));
    await assert.rejects(read(agents));
    assert.equal(await read(manifest), beforeConflictManifest);

    await assert.rejects(
      installPlugin(root, "one", [
        {
          ...batch("same\n")[0]!,
          files: [{ contents: "same\n", executable: true, path: "shared.txt" }],
        },
        batch("same\n")[1]!,
      ]),
      /executable intent/u
    );

    await assert.rejects(
      installPlugin(root, "one", [
        {
          dir: root,
          displayName: "Claude Code",
          files: [
            {
              contents: JSON.stringify({
                mcpServers: { server: { command: "claude" } },
              }),
              path: ".mcp.json",
            },
          ],
          harness: "claude",
        },
        {
          dir: root,
          displayName: "Qoder CLI",
          files: [
            {
              contents: JSON.stringify({
                mcpServers: { server: { command: "qoder" } },
              }),
              path: ".mcp.json",
            },
          ],
          harness: "qoder",
        },
      ]),
      /differing JSON value server/u
    );

    await installPlugin(root, "one", [
      {
        dir: root,
        displayName: "Claude Code",
        files: [
          {
            contents: `${JSON.stringify({ mcpServers: { claude: { command: "same" } } })}\n`,
            path: ".mcp.json",
          },
        ],
        harness: "claude",
      },
      {
        dir: root,
        displayName: "Qoder CLI",
        files: [
          {
            contents: `${JSON.stringify({ mcpServers: { qoder: { command: "same" } } })}\n`,
            path: ".mcp.json",
          },
        ],
        harness: "qoder",
      },
    ]);
    const mergedJson = await read(path.join(root, ".mcp.json"));
    assert.match(mergedJson, /claude/u);
    assert.match(mergedJson, /qoder/u);
    await uninstallPlugin(root, "one");
    await assert.rejects(read(path.join(root, ".mcp.json")));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("partial harness reinstall honors same-plugin sibling ownership", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const shared = path.join(root, "shared.txt");
  const manifest = path.join(root, ".soubi", "manifest.json");
  const both = [
    {
      dir: root,
      displayName: "Cursor",
      files: [{ contents: "shared\n", path: "shared.txt" }],
      harness: "cursor" as const,
    },
    {
      dir: root,
      displayName: "Windsurf",
      files: [{ contents: "shared\n", path: "shared.txt" }],
      harness: "windsurf" as const,
    },
  ];
  try {
    await installPlugin(root, "one", both);
    const beforeManifest = await read(manifest);
    await assert.rejects(
      installPlugin(root, "one", [
        {
          ...both[0]!,
          files: [{ contents: "diverged\n", path: "shared.txt" }],
        },
      ]),
      /another plugin|shared owner|conflicts/u
    );
    assert.equal(await read(shared), "shared\n");
    assert.equal(await read(manifest), beforeManifest);

    await installPlugin(root, "one", [{ ...both[0]!, files: [] }]);
    assert.equal(await read(shared), "shared\n");
    await uninstallPlugin(root, "one");
    await assert.rejects(read(shared));

    const managed = managedInstructions("one", "shared");
    const managedTargets = both.map((entry) => ({
      ...entry,
      files: [{ contents: managed, path: "AGENTS.md" }],
    }));
    await installPlugin(root, "one", managedTargets);
    await assert.rejects(
      installPlugin(root, "one", [
        {
          ...managedTargets[0]!,
          files: [
            {
              contents: managedInstructions("one", "diverged"),
              path: "AGENTS.md",
            },
          ],
        },
      ]),
      /unselected sibling harness/u
    );
    await installPlugin(root, "one", [{ ...managedTargets[0]!, files: [] }]);
    assert.match(await read(path.join(root, "AGENTS.md")), /soubi:one/u);
    await uninstallPlugin(root, "one");
    await assert.rejects(read(path.join(root, "AGENTS.md")));

    const jsonTargets = both.map((entry) => ({
      ...entry,
      files: [
        {
          contents: json({ command: "shared" }),
          path: ".amp/settings.json",
        },
      ],
    }));
    await installPlugin(root, "one", jsonTargets);
    await assert.rejects(
      installPlugin(root, "one", [
        {
          ...jsonTargets[0]!,
          files: [
            {
              contents: json({ command: "diverged" }),
              path: ".amp/settings.json",
            },
          ],
        },
      ]),
      /unselected sibling harness/u
    );
    await installPlugin(root, "one", [{ ...jsonTargets[0]!, files: [] }]);
    assert.match(
      await read(path.join(root, ".amp", "settings.json")),
      /shared/u
    );
    await uninstallPlugin(root, "one");
    await assert.rejects(read(path.join(root, ".amp", "settings.json")));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("owned installs migrate from the former nested harness root", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const formerRoot = path.join(root, ".cursor");
  const rel = ".cursor/commands/review.md";
  const doubled = path.join(formerRoot, rel);
  const corrected = path.join(root, rel);
  try {
    await installPlugin(root, "one", [
      {
        dir: formerRoot,
        displayName: "Cursor",
        files: [{ contents: "review\n", path: rel }],
        harness: "cursor",
      },
    ]);
    assert.equal(await read(doubled), "review\n");

    await installPlugin(root, "one", [
      {
        dir: root,
        displayName: "Cursor",
        files: [{ contents: "review\n", path: rel }],
        harness: "cursor",
      },
    ]);
    await assert.rejects(read(doubled));
    assert.equal(await read(corrected), "review\n");
    const manifest = await read(path.join(root, ".soubi", "manifest.json"));
    assert.match(manifest, new RegExp(`"dir": "${root}"`, "u"));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("managed markers support every exact output path and fail closed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const claude = path.join(root, "CLAUDE.md");
  const agents = path.join(root, "AGENTS.md");
  try {
    await fs.writeFile(claude, "");
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "x"), "CLAUDE.md")
    );
    let manifest = await read(path.join(root, ".soubi", "manifest.json"));
    assert.match(manifest, /managed-block/);
    assert.match(manifest, /preexisting/);
    await uninstallPlugin(root, "one");
    assert.equal(await read(claude), "");
    await fs.writeFile(agents, "outside\n");
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "x"), "AGENTS.md")
    );
    manifest = await read(path.join(root, ".soubi", "manifest.json"));
    assert.match(manifest, /preexisting/);
    await installPlugin(
      root,
      "two",
      target(root, managedInstructions("two", "y"), "AGENTS.md")
    );
    await uninstallPlugin(root, "one");
    assert.doesNotMatch(await read(agents), /soubi:one/);
    assert.match(await read(agents), /outside|soubi:two/);

    // A managed output cannot coexist with a plain owner, and malformed own markers retain bytes/state.
    await installPlugin(root, "plain", target(root, "plain\n", "plain.md"));
    await assert.rejects(
      installPlugin(
        root,
        "managed",
        target(root, managedInstructions("managed", "x"), "plain.md")
      ),
      /plain-file owner/u
    );
    const cases = [
      `${managedInstructions("two", "y")}${managedInstructions("two", "z")}`,
      `<!-- soubi:two START (managed — edit the plugin source, not this file) -->\n<!-- soubi:two START (managed — edit the plugin source, not this file) -->\n<!-- soubi:two END -->\n`,
      "<!-- soubi:two END -->\n<!-- soubi:two START (managed — edit the plugin source, not this file) -->\n",
      "<!-- soubi:two START (managed — edit the plugin source, not this file) -->",
      managedInstructions("two", "hand edited"),
    ];
    for (const contents of cases) {
      await fs.writeFile(agents, contents);
      const beforeManifest = await read(
        path.join(root, ".soubi", "manifest.json")
      );
      await assert.rejects(
        installPlugin(
          root,
          "two",
          target(root, managedInstructions("two", "y"), "AGENTS.md")
        )
      );
      assert.equal(await read(agents), contents);
      assert.equal(
        await read(path.join(root, ".soubi", "manifest.json")),
        beforeManifest
      );
    }
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("unowned differing managed block conflicts before any mutation", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const first = path.join(root, "first.txt");
  const agents = path.join(root, "AGENTS.md");
  const manifest = path.join(root, ".soubi", "manifest.json");
  const before = Buffer.from(managedInstructions("one", "old"));
  try {
    await fs.writeFile(agents, before);
    await assert.rejects(
      installPlugin(root, "one", [
        ...target(root, "first\n", "first.txt"),
        {
          ...target(root, managedInstructions("one", "new"), "AGENTS.md")[0]!,
          displayName: "Kiro",
          harness: "kiro" as const,
        },
      ]),
      /unowned managed block conflicts/u
    );
    assert.deepEqual(await fs.readFile(agents), before);
    await assert.rejects(read(first));
    await assert.rejects(read(manifest));
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("managed block removal distinguishes block and containing-file provenance", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const missing = path.join(root, "GEMINI.md");
  const existing = path.join(root, "existing.md");
  const stale = path.join(root, "stale.md");
  const empty = [
    { dir: root, displayName: "Amp", files: [], harness: "amp" as const },
  ];
  try {
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "x"), "GEMINI.md")
    );
    await uninstallPlugin(root, "one");
    await assert.rejects(read(missing));

    const preexisting = managedInstructions("one", "already here");
    await fs.writeFile(existing, preexisting);
    await installPlugin(root, "one", target(root, preexisting, "existing.md"));
    await uninstallPlugin(root, "one");
    assert.equal(await read(existing), preexisting);

    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "stale"), "stale.md")
    );
    await installPlugin(root, "one", empty);
    await assert.rejects(read(stale));
    await fs.writeFile(stale, "outside\n");
    await installPlugin(
      root,
      "one",
      target(root, managedInstructions("one", "stale"), "stale.md")
    );
    await installPlugin(root, "one", empty);
    assert.equal(await read(stale), "outside\n");
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("JSON stale claims prune only unchanged plugin-owned values", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const empty = [
    { dir: root, displayName: "Amp", files: [], harness: "amp" as const },
  ];
  const file = path.join(root, ".amp", "settings.json");
  try {
    await installPlugin(
      root,
      "one",
      target(root, json({ value: 1 }), ".amp/settings.json")
    );
    await installPlugin(root, "one", empty);
    await assert.rejects(read(file));
    await installPlugin(
      root,
      "one",
      target(root, json({ value: { b: 2, a: 1 } }), ".amp/settings.json")
    );
    await installPlugin(
      root,
      "two",
      target(
        root,
        json(JSON.parse('{"value":{"a":1,"b":2}}')),
        ".amp/settings.json"
      )
    );
    await installPlugin(root, "one", empty);
    assert.match(await read(file), /value/);
    await uninstallPlugin(root, "two");
    await fs.rm(file, { force: true });
    await installPlugin(
      root,
      "one",
      target(root, json({ value: 1 }), ".amp/settings.json")
    );
    await fs.writeFile(
      file,
      `${JSON.stringify({ "amp.mcpServers": { server: { value: 4 } } })}\n`
    );
    await installPlugin(root, "one", empty);
    assert.match(await read(file), /4/);

    const metadata = `${JSON.stringify({ $schema: "plugin-schema", "amp.mcpServers": { server: { value: 1 } } })}\n`;
    await fs.rm(file, { force: true });
    await installPlugin(
      root,
      "one",
      target(root, metadata, ".amp/settings.json")
    );
    await installPlugin(root, "one", empty);
    await assert.rejects(read(file));
    await fs.writeFile(file, `${JSON.stringify({ $schema: "user-schema" })}\n`);
    await installPlugin(
      root,
      "one",
      target(root, metadata, ".amp/settings.json")
    );
    await installPlugin(root, "one", empty);
    assert.match(await read(file), /user-schema/);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("plugin executable intent changes mode without changing preexisting modes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, "run.sh");
  try {
    await installPlugin(root, "one", target(root, "echo hi\n", "run.sh", true));
    assert.equal((await fs.stat(file)).mode & 0o777, 0o755);
    await installPlugin(root, "one", target(root, "echo hi\n", "run.sh"));
    assert.equal((await fs.stat(file)).mode & 0o777, 0o644);
    await installPlugin(root, "one", target(root, "echo hi\n", "run.sh", true));
    assert.equal((await fs.stat(file)).mode & 0o777, 0o755);
    await uninstallPlugin(root, "one");
    await fs.writeFile(file, "echo hi\n");
    await fs.chmod(file, 0o700);
    await installPlugin(root, "one", target(root, "echo hi\n", "run.sh", true));
    assert.equal((await fs.stat(file)).mode & 0o777, 0o700);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: JSON ownership hashes keys and preserves origins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const file = path.join(root, ".amp", "settings.json");
  try {
    // 9/10/13 JSON absent, object key order identity, array/type distinction, and origin preservation.
    await installPlugin(
      root,
      "one",
      target(root, json({ a: 1, b: 2 }), ".amp/settings.json")
    );
    await installPlugin(
      root,
      "two",
      target(root, json({ a: 1, b: 2 }), ".amp/settings.json")
    );
    await uninstallPlugin(root, "one");
    assert.ok((await read(file)).includes('"server"'));
    await uninstallPlugin(root, "two");
    await assert.rejects(read(file));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, `${JSON.stringify({ $schema: "x" })}\n`);
    await installPlugin(
      root,
      "one",
      target(root, json({ command: "a" }), ".amp/settings.json")
    );
    const result = await uninstallPlugin(root, "one");
    assert.ok((result[0]?.preserved ?? 0) >= 1);
    assert.match(await read(file), /\$schema/);

    // Different JSON values conflict; a user edit is retained on uninstall.
    await installPlugin(
      root,
      "one",
      target(root, json({ values: [1] }), ".amp/settings.json")
    );
    await assert.rejects(
      installPlugin(
        root,
        "two",
        target(root, json({ values: ["1"] }), ".amp/settings.json")
      ),
      /conflicts/u
    );
    await fs.writeFile(
      file,
      `${JSON.stringify({ "amp.mcpServers": { server: { values: [2] } }, $schema: "x" })}\n`
    );
    const edited = await uninstallPlugin(root, "one");
    assert.ok((edited[0]?.preserved ?? 0) >= 1);
    assert.match(await read(file), /values/);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership table: legacy migration and uninstall fail closed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  const manifest = path.join(root, ".soubi", "manifest.json");
  try {
    await fs.mkdir(path.dirname(manifest), { recursive: true });
    await fs.writeFile(path.join(root, "old.txt"), "old\n");
    await fs.writeFile(
      manifest,
      `${JSON.stringify({ plugins: { one: { targets: [{ harness: "amp", dir: root, files: ["old.txt"], json: [] }] } }, version: 1 })}\n`
    );
    // 11 partial/mismatched output is not promoted; 12 uninstall tells the user to reinstall.
    await assert.rejects(
      installPlugin(root, "one", target(root, "new\n")),
      /legacy target is stale/u
    );
    await assert.rejects(
      uninstallPlugin(root, "one"),
      /reinstall.*same harnesses/u
    );
    assert.equal(await read(path.join(root, "old.txt")), "old\n");

    await installPlugin(root, "one", target(root, "old\n", "old.txt"));
    const promoted = JSON.parse(await read(manifest)) as { version: number };
    assert.equal(promoted.version, 2);

    const sharedJson = path.join(root, ".amp", "settings.json");
    await fs.mkdir(path.dirname(sharedJson), { recursive: true });
    await fs.writeFile(sharedJson, json({ command: "legacy" }));
    await fs.writeFile(
      manifest,
      `${JSON.stringify({
        plugins: {
          one: {
            targets: [
              {
                dir: root,
                files: [],
                harness: "amp",
                json: [
                  {
                    container: "amp.mcpServers",
                    file: ".amp/settings.json",
                    keys: ["server"],
                  },
                ],
              },
              { dir: root, files: ["old.txt"], harness: "kiro", json: [] },
            ],
          },
        },
        version: 1,
      })}\n`
    );
    await installPlugin(
      root,
      "one",
      target(root, json({ command: "legacy" }), ".amp/settings.json")
    );
    assert.match(await read(manifest), /legacy-v1/);
    const mismatch = path.join(root, "mismatch");
    await fs.writeFile(
      manifest,
      `${JSON.stringify({ plugins: { one: { targets: [{ dir: mismatch, files: [], harness: "amp", json: [] }] } }, version: 1 })}\n`
    );
    await assert.rejects(
      installPlugin(root, "one", target(root, "old\n", "old.txt")),
      /directory differs/u
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("ownership manifest stores only hashes and origins", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-ownership-"));
  try {
    // 14 no generated commands, args, env, secret, or full content is retained.
    await installPlugin(root, "one", [
      {
        dir: root,
        displayName: "Amp",
        files: [
          { contents: "TOP_SECRET=not-in-manifest\n", path: "thing.txt" },
          {
            contents: `${JSON.stringify({ "amp.mcpServers": { secret: { args: ["--token", "ARG_SECRET"], command: "secret-command", env: { API_SECRET: "ENV_SECRET" } } } })}\n`,
            path: ".amp/settings.json",
          },
        ],
        harness: "amp",
      },
    ]);
    const manifest = await read(path.join(root, ".soubi", "manifest.json"));
    assert.match(manifest, /contentHash/);
    assert.match(manifest, /origin/);
    assert.doesNotMatch(
      manifest,
      /TOP_SECRET|ARG_SECRET|ENV_SECRET|secret-command/
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
