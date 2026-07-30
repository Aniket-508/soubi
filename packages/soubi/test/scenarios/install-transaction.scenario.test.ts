/* eslint-disable @typescript-eslint/no-non-null-assertion, no-await-in-loop, no-bitwise, no-unreachable-loop, promise/avoid-new, sort-keys, unicorn/no-await-expression-member, unicorn/prefer-event-target, unicorn/prefer-top-level-await */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { installPlugin, listInstalled } from "../../src/install/index.js";
import {
  acquireInstallLock,
  expectedFileState,
  recoverInstallTransactions,
  releaseInstallLock,
  runInstallTransaction,
} from "../../src/install/transaction/engine.js";
import type {
  TransactionMutation,
  TransactionPhase,
} from "../../src/install/transaction/engine.js";

const manifest = (plugins: Record<string, unknown> = {}): Buffer =>
  Buffer.from(`${JSON.stringify({ plugins, version: 2 }, null, 2)}\n`);

const fileMode = async (file: string): Promise<number> =>
  (await fs.stat(file)).mode & 0o777;

const transactionEntries = async (root: string): Promise<string[]> => {
  try {
    return await fs.readdir(path.join(root, ".soubi", "transactions"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
};

const setup = async (): Promise<{
  root: string;
  first: string;
  second: string;
  manifestFile: string;
  mutations: TransactionMutation[];
}> => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-transaction-"));
  const first = path.join(root, "first.txt");
  const second = path.join(root, "second.txt");
  const manifestFile = path.join(root, ".soubi", "manifest.json");
  await fs.mkdir(path.dirname(manifestFile), { recursive: true });
  await fs.writeFile(first, "before-first");
  await fs.chmod(first, 0o640);
  await fs.writeFile(manifestFile, manifest());
  await fs.chmod(manifestFile, 0o640);
  return {
    first,
    manifestFile,
    mutations: [
      {
        absolutePath: first,
        after: { contents: Buffer.from("after-first"), mode: 0o755 },
        expected: expectedFileState(Buffer.from("before-first"), 0o640),
        logicalPath: "first.txt",
      },
      {
        absolutePath: second,
        after: { contents: Buffer.from("TOP-SECRET-STAGE"), mode: 0o644 },
        expected: expectedFileState(null),
        logicalPath: "second.txt",
      },
    ],
    root,
    second,
  };
};

const assertBefore = async (
  fixture: Awaited<ReturnType<typeof setup>>
): Promise<void> => {
  assert.equal(await fs.readFile(fixture.first, "utf-8"), "before-first");
  assert.equal(await fileMode(fixture.first), 0o640);
  await assert.rejects(fs.readFile(fixture.second), /ENOENT/u);
  assert.deepEqual(await fs.readFile(fixture.manifestFile), manifest());
  assert.equal(await fileMode(fixture.manifestFile), 0o640);
  assert.deepEqual(await transactionEntries(fixture.root), []);
};

test("precommit phase failures roll back every mutation and exact modes", async () => {
  const cases: {
    phase: string;
    index?: number;
  }[] = [
    { index: 1, phase: "prepare-before" },
    { phase: "journal-prepared" },
    { phase: "journal-applying" },
    { index: 0, phase: "before-mutation" },
    { phase: "before-chmod" },
    { phase: "before-rename" },
    { index: 0, phase: "after-mutation" },
    { index: 1, phase: "after-mutation" },
    { phase: "before-manifest" },
  ];
  for (const failure of cases) {
    const fixture = await setup();
    let fired = false;
    try {
      await assert.rejects(
        runInstallTransaction(
          fixture.root,
          "install",
          "test",
          fixture.mutations,
          manifest({ next: { targets: [] } }),
          expectedFileState(manifest(), 0o640),
          {
            onPhase: (event) => {
              if (
                !fired &&
                event.phase === failure.phase &&
                (failure.index === undefined || event.index === failure.index)
              ) {
                fired = true;
                throw new Error(`injected ${failure.phase}`);
              }
            },
          }
        ),
        new RegExp(`injected ${failure.phase}`, "u")
      );
      assert.equal(fired, true, failure.phase);
      await assertBefore(fixture);
    } finally {
      await fs.rm(fixture.root, { force: true, recursive: true });
    }
  }
});

test("preflight changes to a destination or manifest abort without mutation", async () => {
  const destinationChanged = await setup();
  try {
    await fs.writeFile(destinationChanged.first, "user-edit");
    await fs.chmod(destinationChanged.first, 0o600);
    await assert.rejects(
      runInstallTransaction(
        destinationChanged.root,
        "install",
        "test",
        destinationChanged.mutations,
        manifest({ next: { targets: [] } }),
        expectedFileState(manifest(), 0o640)
      ),
      /preflight.*first\.txt/u
    );
    assert.equal(
      await fs.readFile(destinationChanged.first, "utf-8"),
      "user-edit"
    );
    assert.equal(await fileMode(destinationChanged.first), 0o600);
    await assert.rejects(fs.readFile(destinationChanged.second), /ENOENT/u);
    assert.deepEqual(
      await fs.readFile(destinationChanged.manifestFile),
      manifest()
    );
    assert.deepEqual(await transactionEntries(destinationChanged.root), []);
  } finally {
    await fs.rm(destinationChanged.root, { force: true, recursive: true });
  }

  const manifestChanged = await setup();
  const userManifest = manifest({ user: { targets: [] } });
  try {
    await fs.writeFile(manifestChanged.manifestFile, userManifest);
    await assert.rejects(
      runInstallTransaction(
        manifestChanged.root,
        "install",
        "test",
        manifestChanged.mutations,
        manifest({ next: { targets: [] } }),
        expectedFileState(manifest(), 0o640)
      ),
      /preflight.*\.soubi\/manifest\.json/u
    );
    assert.equal(
      await fs.readFile(manifestChanged.first, "utf-8"),
      "before-first"
    );
    await assert.rejects(fs.readFile(manifestChanged.second), /ENOENT/u);
    assert.deepEqual(
      await fs.readFile(manifestChanged.manifestFile),
      userManifest
    );
    assert.deepEqual(await transactionEntries(manifestChanged.root), []);
  } finally {
    await fs.rm(manifestChanged.root, { force: true, recursive: true });
  }
});

test("Soubi internal paths and contained aliases are reserved", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-transaction-"));
  const manifestFile = path.join(root, ".soubi", "manifest.json");
  try {
    await assert.rejects(
      installPlugin(root, "adversary", [
        {
          dir: root,
          displayName: "Amp",
          files: [{ contents: "owned", path: ".soubi/owned.txt" }],
          harness: "amp",
        },
      ]),
      /reserved internal namespace/u
    );
    await assert.rejects(fs.readFile(manifestFile), /ENOENT/u);
    await assert.rejects(
      fs.readFile(path.join(root, ".soubi", "owned.txt")),
      /ENOENT/u
    );

    const lock = await acquireInstallLock(root);
    try {
      const lockContents = await fs.readFile(lock.lockPath);
      const lockMode = await fileMode(lock.lockPath);
      await assert.rejects(
        runInstallTransaction(
          root,
          "install",
          "adversary",
          [
            {
              absolutePath: lock.lockPath,
              after: { contents: Buffer.from("replaced"), mode: 0o600 },
              expected: expectedFileState(lockContents, lockMode),
              logicalPath: ".soubi/install.lock",
            },
          ],
          manifest({ adversary: { targets: [] } }),
          expectedFileState(null)
        ),
        /reserved internal namespace/u
      );
      assert.deepEqual(await fs.readFile(lock.lockPath), lockContents);

      const alias = path.join(root, "internal-alias");
      await fs.symlink(".soubi", alias);
      await assert.rejects(
        runInstallTransaction(
          root,
          "install",
          "adversary",
          [
            {
              absolutePath: path.join(alias, "aliased.txt"),
              after: { contents: Buffer.from("replaced"), mode: 0o600 },
              expected: expectedFileState(null),
              logicalPath: "internal-alias/aliased.txt",
            },
          ],
          manifest({ adversary: { targets: [] } }),
          expectedFileState(null)
        ),
        /reserved internal namespace/u
      );
      assert.deepEqual(await fs.readFile(lock.lockPath), lockContents);
      await assert.rejects(
        fs.readFile(path.join(root, ".soubi", "aliased.txt")),
        /ENOENT/u
      );
    } finally {
      await releaseInstallLock(lock);
    }
    await assert.rejects(
      fs.readFile(path.join(root, ".soubi", "install.lock"))
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("delete failure is unchanged and rollback can be repeated safely", async () => {
  const fixture = await setup();
  try {
    let fired = false;
    await assert.rejects(
      runInstallTransaction(
        fixture.root,
        "uninstall",
        "test",
        [
          {
            absolutePath: fixture.first,
            after: null,
            expected: expectedFileState(Buffer.from("before-first"), 0o640),
            logicalPath: "first.txt",
          },
        ],
        manifest(),
        expectedFileState(manifest(), 0o640),
        {
          onPhase: ({ phase }) => {
            if (phase === "before-delete" && !fired) {
              fired = true;
              throw new Error("injected delete");
            }
          },
        }
      ),
      /injected delete/u
    );
    await assertBefore(fixture);
    await recoverInstallTransactions(fixture.root);
    await assertBefore(fixture);
  } finally {
    await fs.rm(fixture.root, { force: true, recursive: true });
  }
});

test("journal is private, excludes payload bytes, and records manifest last", async () => {
  const fixture = await setup();
  const events: TransactionPhase[] = [];
  try {
    await runInstallTransaction(
      fixture.root,
      "install",
      "test",
      fixture.mutations,
      manifest({ next: { targets: [] } }),
      expectedFileState(manifest(), 0o640),
      {
        onPhase: async (event) => {
          events.push(event);
          if (event.phase !== "journal-prepared") {
            return;
          }
          const transactionRoot = path.join(
            fixture.root,
            ".soubi",
            "transactions"
          );
          const [id] = await fs.readdir(transactionRoot);
          assert.ok(id);
          const directory = path.join(transactionRoot, id);
          assert.equal(await fileMode(transactionRoot), 0o700);
          assert.equal(await fileMode(directory), 0o700);
          assert.equal(await fileMode(path.join(directory, "before")), 0o700);
          assert.equal(await fileMode(path.join(directory, "after")), 0o700);
          const journal = path.join(directory, "journal.json");
          assert.equal(await fileMode(journal), 0o600);
          for (const folder of ["before", "after"]) {
            for (const file of await fs.readdir(path.join(directory, folder))) {
              assert.equal(
                await fileMode(path.join(directory, folder, file)),
                0o600
              );
            }
          }
          const journalText = await fs.readFile(journal, "utf-8");
          assert.doesNotMatch(journalText, /TOP-SECRET-STAGE/u);
          assert.doesNotMatch(journalText, /after-first/u);
        },
      }
    );
    assert.equal(await fs.readFile(fixture.first, "utf-8"), "after-first");
    assert.equal(await fileMode(fixture.first), 0o755);
    assert.equal(
      await fs.readFile(fixture.second, "utf-8"),
      "TOP-SECRET-STAGE"
    );
    const afterMutation = events
      .map((event, index) => ({ event, index }))
      .filter(({ event }) => event.phase === "after-mutation");
    const beforeManifest = events.findIndex(
      (event) => event.phase === "before-manifest"
    );
    assert.deepEqual(
      afterMutation.map(({ event }) => event.index),
      [0, 1]
    );
    assert.ok(afterMutation.every(({ index }) => index < beforeManifest));
    assert.ok(
      beforeManifest <
        events.findIndex((event) => event.phase === "after-manifest")
    );
    assert.deepEqual(await transactionEntries(fixture.root), []);
  } finally {
    await fs.rm(fixture.root, { force: true, recursive: true });
  }
});

test("a post-manifest cleanup failure is recognized as committed next time", async () => {
  for (const stoppedPhase of [
    "after-manifest",
    "journal-manifest-committed",
    "before-cleanup",
  ]) {
    const fixture = await setup();
    let fired = false;
    try {
      await assert.rejects(
        runInstallTransaction(
          fixture.root,
          "install",
          "test",
          fixture.mutations,
          manifest({ next: { targets: [] } }),
          expectedFileState(manifest(), 0o640),
          {
            onPhase: ({ phase }) => {
              if (!fired && phase === stoppedPhase) {
                fired = true;
                throw new Error(`injected ${stoppedPhase}`);
              }
            },
          }
        ),
        new RegExp(`injected ${stoppedPhase}`, "u")
      );
      assert.equal((await transactionEntries(fixture.root)).length, 1);
      await recoverInstallTransactions(fixture.root);
      assert.equal(await fs.readFile(fixture.first, "utf-8"), "after-first");
      assert.equal(
        await fs.readFile(fixture.second, "utf-8"),
        "TOP-SECRET-STAGE"
      );
      assert.deepEqual(
        await fs.readFile(fixture.manifestFile),
        manifest({ next: { targets: [] } })
      );
      assert.deepEqual(await transactionEntries(fixture.root), []);
    } finally {
      await fs.rm(fixture.root, { force: true, recursive: true });
    }
  }
});

test("contained symlink targets are updated without replacing the link", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-transaction-"));
  const actual = path.join(root, "actual.txt");
  const link = path.join(root, "linked.txt");
  const manifestFile = path.join(root, ".soubi", "manifest.json");
  try {
    await fs.mkdir(path.dirname(manifestFile), { recursive: true });
    await fs.writeFile(actual, "before");
    await fs.writeFile(manifestFile, manifest());
    await fs.symlink("actual.txt", link);
    await runInstallTransaction(
      root,
      "install",
      "test",
      [
        {
          absolutePath: link,
          after: { contents: Buffer.from("after"), mode: 0o644 },
          expected: expectedFileState(
            Buffer.from("before"),
            await fileMode(actual)
          ),
          logicalPath: "linked.txt",
        },
      ],
      manifest({ next: { targets: [] } }),
      expectedFileState(manifest(), await fileMode(manifestFile))
    );
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true);
    assert.equal(await fs.readFile(actual, "utf-8"), "after");
    await runInstallTransaction(
      root,
      "uninstall",
      "test",
      [
        {
          absolutePath: link,
          after: null,
          expected: expectedFileState(Buffer.from("after"), 0o644),
          logicalPath: "linked.txt",
        },
      ],
      manifest(),
      expectedFileState(
        manifest({ next: { targets: [] } }),
        await fileMode(manifestFile)
      )
    );
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true);
    await assert.rejects(fs.readFile(actual), /ENOENT/u);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

const lockRecord = (hostname: string, pid = process.pid): string =>
  `${JSON.stringify({
    hostname,
    pid,
    startedAt: new Date().toISOString(),
    token: "00000000-0000-4000-8000-000000000000",
    version: 1,
  })}\n`;

test("live, malformed, foreign, and indeterminate locks fail closed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-lock-"));
  const soubi = path.join(root, ".soubi");
  const lockFile = path.join(soubi, "install.lock");
  await fs.mkdir(soubi);
  try {
    const active = await acquireInstallLock(root);
    await assert.rejects(
      acquireInstallLock(root),
      /another operation is active/u
    );
    assert.equal(await fileMode(lockFile), 0o600);
    await releaseInstallLock(active);

    await fs.writeFile(lockFile, "{ malformed\n");
    await assert.rejects(acquireInstallLock(root), /install\.lock.*malformed/u);
    await fs.rm(lockFile);

    await fs.writeFile(lockFile, lockRecord("another-host.invalid"));
    await assert.rejects(acquireInstallLock(root), /another-host\.invalid/u);
    await fs.rm(lockFile);

    const indeterminateLock = lockRecord(os.hostname());
    await fs.writeFile(lockFile, indeterminateLock);
    const originalKill = process.kill;
    process.kill = (() => {
      const error = new Error("indeterminate") as NodeJS.ErrnoException;
      error.code = "EIO";
      throw error;
    }) as typeof process.kill;
    try {
      await assert.rejects(
        acquireInstallLock(root),
        /cannot determine.*alive/u
      );
    } finally {
      process.kill = originalKill;
    }
    assert.equal(await fs.readFile(lockFile, "utf-8"), indeterminateLock);
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});

const waitForReady = async (child: ReturnType<typeof spawn>): Promise<void> => {
  let output = "";
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(`child did not become ready; output=${output}`)),
      15_000
    );
    child.stdout!.setEncoding("utf-8");
    child.stdout!.on("data", (chunk: string) => {
      output += chunk;
      if (output.includes("READY\n")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      if (!output.includes("READY\n")) {
        clearTimeout(timeout);
        reject(new Error(`child exited ${code}; output=${output}`));
      }
    });
  });
};

const crashChild = async (
  root: string,
  stoppedPhase:
    | "after-manifest"
    | "after-mutation"
    | "before-rename"
    | "journal-prepared"
): Promise<ReturnType<typeof spawn>> => {
  const moduleUrl = new URL(
    "../../src/install/transaction/engine.ts",
    import.meta.url
  ).href;
  const source = `
    import { promises as fs } from "node:fs";
    import { expectedFileState, runInstallTransaction, withInstallLock } from ${JSON.stringify(moduleUrl)};
    const root = ${JSON.stringify(root)};
    await withInstallLock(root, async () => {
      const destination = root + "/crash.txt";
      const manifestFile = root + "/.soubi/manifest.json";
      await runInstallTransaction(
        root,
        "install",
        "child",
        [{
          logicalPath: "crash.txt",
          absolutePath: destination,
          expected: expectedFileState(await fs.readFile(destination), (await fs.stat(destination)).mode % 512),
          after: { contents: Buffer.from("after-crash"), mode: 420 }
        }],
        Buffer.from(JSON.stringify({ version: 2, plugins: { child: { targets: [] } } }, null, 2) + "\\n"),
        expectedFileState(await fs.readFile(manifestFile), (await fs.stat(manifestFile)).mode % 512),
        { onPhase: async ({ phase }) => {
          if (phase === ${JSON.stringify(stoppedPhase)}) {
            process.stdout.write("READY\\n");
            await new Promise(() => {});
          }
        }}
      );
    });
  `;
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "--eval", source],
    { cwd: path.resolve("."), stdio: ["ignore", "pipe", "pipe"] }
  );
  await waitForReady(child);
  return child;
};

test("a killed process is rolled back or completed by the next list operation", async () => {
  for (const stoppedPhase of [
    "journal-prepared",
    "before-rename",
    "after-mutation",
    "after-manifest",
  ] as const) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-crash-"));
    const manifestFile = path.join(root, ".soubi", "manifest.json");
    const destination = path.join(root, "crash.txt");
    let child: ReturnType<typeof spawn> | undefined;
    try {
      await fs.mkdir(path.dirname(manifestFile), { recursive: true });
      await fs.writeFile(manifestFile, manifest());
      await fs.writeFile(destination, "before-crash");
      child = await crashChild(root, stoppedPhase);
      child.kill("SIGKILL");
      await once(child, "exit");
      child = undefined;
      if (stoppedPhase === "after-manifest") {
        assert.deepEqual(await listInstalled(root), ["child"]);
        assert.equal(await fs.readFile(destination, "utf-8"), "after-crash");
      } else {
        assert.deepEqual(await listInstalled(root), []);
        assert.equal(await fs.readFile(destination, "utf-8"), "before-crash");
      }
      assert.deepEqual(await transactionEntries(root), []);
      assert.equal(
        (await fs.readdir(root)).some((entry) =>
          entry.startsWith(".soubi-tmp-")
        ),
        false
      );
      await assert.rejects(
        fs.readFile(path.join(root, ".soubi", "install.lock"))
      );
    } finally {
      if (child && child.exitCode === null) {
        child.kill("SIGKILL");
        await once(child, "exit");
      }
      await fs.rm(root, { force: true, recursive: true });
    }
  }
});

test("recovery preserves and reports a post-crash edit that matches neither snapshot", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-crash-"));
  const manifestFile = path.join(root, ".soubi", "manifest.json");
  const destination = path.join(root, "crash.txt");
  let child: ReturnType<typeof spawn> | undefined;
  try {
    await fs.mkdir(path.dirname(manifestFile), { recursive: true });
    await fs.writeFile(manifestFile, manifest());
    await fs.writeFile(destination, "before-crash");
    child = await crashChild(root, "after-mutation");
    child.kill("SIGKILL");
    await once(child, "exit");
    child = undefined;
    await fs.writeFile(destination, "post-crash-user-edit");
    await assert.rejects(listInstalled(root), /crash\.txt.*neither/u);
    assert.equal(
      await fs.readFile(destination, "utf-8"),
      "post-crash-user-edit"
    );
    assert.equal((await transactionEntries(root)).length, 1);
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGKILL");
      await once(child, "exit");
    }
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("recovery preserves a manifest matching neither snapshot", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-crash-"));
  const manifestFile = path.join(root, ".soubi", "manifest.json");
  const destination = path.join(root, "crash.txt");
  const editedManifest = manifest({ user: { targets: [] } });
  let child: ReturnType<typeof spawn> | undefined;
  try {
    await fs.mkdir(path.dirname(manifestFile), { recursive: true });
    await fs.writeFile(manifestFile, manifest());
    await fs.writeFile(destination, "before-crash");
    child = await crashChild(root, "after-mutation");
    child.kill("SIGKILL");
    await once(child, "exit");
    child = undefined;
    await fs.writeFile(manifestFile, editedManifest);
    await assert.rejects(
      listInstalled(root),
      /\.soubi\/manifest\.json.*neither/u
    );
    assert.equal(await fs.readFile(destination, "utf-8"), "after-crash");
    assert.deepEqual(await fs.readFile(manifestFile), editedManifest);
    assert.equal((await transactionEntries(root)).length, 1);
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGKILL");
      await once(child, "exit");
    }
    await fs.rm(root, { force: true, recursive: true });
  }
});

test("recovery rejects journal, directory, and payload symlinks", async () => {
  for (const topology of ["journal", "before", "payload"] as const) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-topology-"));
    const manifestFile = path.join(root, ".soubi", "manifest.json");
    const destination = path.join(root, "crash.txt");
    const outsideDirectory = path.join(root, "outside");
    const outsideSentinel = path.join(outsideDirectory, "sentinel.txt");
    let child: ReturnType<typeof spawn> | undefined;
    try {
      await fs.mkdir(path.dirname(manifestFile), { recursive: true });
      await fs.mkdir(outsideDirectory);
      await fs.writeFile(outsideSentinel, "outside-sentinel");
      await fs.writeFile(manifestFile, manifest());
      await fs.writeFile(destination, "before-crash");
      child = await crashChild(root, "after-mutation");
      child.kill("SIGKILL");
      await once(child, "exit");
      child = undefined;

      const [id] = await transactionEntries(root);
      assert.ok(id);
      const transaction = path.join(root, ".soubi", "transactions", id);
      const journal = path.join(transaction, "journal.json");
      if (topology === "journal") {
        await fs.rm(journal);
        await fs.symlink(outsideSentinel, journal);
      } else if (topology === "before") {
        const before = path.join(transaction, "before");
        await fs.rm(before, { recursive: true });
        await fs.symlink(outsideDirectory, before);
      } else {
        const parsed = JSON.parse(await fs.readFile(journal, "utf-8")) as {
          mutations: { before: { exists: boolean; file?: string } }[];
        };
        const beforeFile = parsed.mutations[0]?.before.file;
        assert.ok(beforeFile);
        const payload = path.join(transaction, "before", beforeFile);
        await fs.rm(payload);
        await fs.symlink(outsideSentinel, payload);
      }

      await assert.rejects(
        recoverInstallTransactions(root),
        /symlink|real directory|regular non-symlink/u
      );
      assert.equal(
        await fs.readFile(outsideSentinel, "utf-8"),
        "outside-sentinel"
      );
      assert.equal(await fs.readFile(destination, "utf-8"), "after-crash");
      assert.deepEqual(await fs.readFile(manifestFile), manifest());
      assert.equal((await transactionEntries(root)).length, 1);
    } finally {
      if (child && child.exitCode === null) {
        child.kill("SIGKILL");
        await once(child, "exit");
      }
      await fs.rm(root, { force: true, recursive: true });
    }
  }
});

test("unknown or multiple transaction entries fail closed", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "soubi-transaction-"));
  const transactions = path.join(root, ".soubi", "transactions");
  try {
    await fs.mkdir(transactions, { recursive: true });
    await fs.writeFile(path.join(transactions, "unknown"), "x");
    await assert.rejects(
      recoverInstallTransactions(root),
      /unknown transaction entry/u
    );
    await fs.rm(path.join(transactions, "unknown"));
    const invalid = path.join(transactions, "not-a-uuid");
    await fs.mkdir(invalid);
    await assert.rejects(
      recoverInstallTransactions(root),
      /directory name is not a UUID/u
    );
    assert.equal((await fs.lstat(invalid)).isDirectory(), true);
    await fs.rm(invalid, { recursive: true });
    await fs.mkdir(path.join(transactions, randomUUID()));
    await fs.mkdir(path.join(transactions, randomUUID()));
    await assert.rejects(
      recoverInstallTransactions(root),
      /more than one unfinished transaction/u
    );
  } finally {
    await fs.rm(root, { force: true, recursive: true });
  }
});
