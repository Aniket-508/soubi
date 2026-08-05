import assert from "node:assert/strict";
import { test } from "node:test";

import { ADAPTERS } from "../../src/adapters.js";
import { compile } from "../../src/compiler/index.js";
import { CAPABILITIES } from "../../src/core/index.js";
import type {
  HookDefinition,
  HookEvent,
  PortablePlugin,
} from "../../src/core/index.js";

const hooks: HookDefinition[] = [
  {
    event: "SessionEnd",
    handler: {
      command: "echo session-end",
      timeoutMs: 3000,
      type: "command",
    },
    id: "session-end",
    kind: "hook",
    matcher: "^other$",
  },
  {
    event: "PermissionRequest",
    handler: {
      command: "echo permission-request",
      timeoutMs: 30_000,
      type: "command",
    },
    id: "permission-request",
    kind: "hook",
    matcher: "^(Bash|apply_patch)$",
  },
  {
    event: "PreCompact",
    handler: { command: "echo pre-compact", type: "command" },
    id: "pre-compact",
    kind: "hook",
    matcher: "manual|auto",
  },
  {
    event: "PostCompact",
    handler: { command: "echo post-compact", type: "command" },
    id: "post-compact",
    kind: "hook",
    matcher: "auto",
  },
  {
    event: "SubagentStart",
    handler: { command: "echo subagent-start", type: "command" },
    id: "subagent-start",
    kind: "hook",
    matcher: "reviewer",
  },
  {
    event: "SubagentStop",
    handler: { command: "echo subagent-stop", type: "command" },
    id: "subagent-stop",
    kind: "hook",
    matcher: "reviewer",
  },
];

const plugin: PortablePlugin = {
  agents: [],
  assets: [],
  commands: [],
  config: { id: "codex-hooks-parity" },
  hooks,
  mcpServers: [],
  rootDir: "/codex-hooks-parity",
  skills: [],
  tools: [],
};

test("Codex emits all directly compatible portable hook events", () => {
  const result = compile(plugin, ADAPTERS, { only: ["codex"] });
  const [output] = result.outputs;
  assert.ok(output);
  assert.equal(output.excluded, false);
  assert.deepEqual(output.warnings, []);

  const file = output.files.find(({ path }) => path === "hooks/hooks.json");
  assert.ok(file);
  const config = JSON.parse(file.contents.toString()) as {
    hooks: Record<
      string,
      {
        hooks: { command: string; timeout?: number; type: string }[];
        matcher: string;
      }[]
    >;
  };

  for (const hook of hooks) {
    const capability = CAPABILITIES.codex.hooks[hook.event];
    assert.ok(capability, `missing Codex capability for ${hook.event}`);
    assert.equal(capability.nativeName, hook.event);

    const groups = config.hooks[hook.event];
    assert.ok(groups, `missing native Codex event ${hook.event}`);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]?.matcher, hook.matcher);
    assert.equal(
      groups[0]?.hooks[0]?.command,
      hook.handler.type === "command" ? hook.handler.command : ""
    );
  }

  assert.equal(config.hooks.SessionEnd?.[0]?.hooks[0]?.timeout, 3);
  assert.equal(config.hooks.PermissionRequest?.[0]?.hooks[0]?.timeout, 30);
});

test("Codex capability flow reflects advisory lifecycle events", () => {
  const expectedFlows: Partial<Record<HookEvent, "blocking" | "observe-only">> =
    {
      PermissionRequest: "blocking",
      PostCompact: "blocking",
      PreCompact: "blocking",
      SessionEnd: "observe-only",
      SubagentStart: "observe-only",
      SubagentStop: "blocking",
    };

  for (const [event, flow] of Object.entries(expectedFlows) as [
    HookEvent,
    "blocking" | "observe-only",
  ][]) {
    assert.equal(CAPABILITIES.codex.hooks[event]?.flow, flow);
  }
});
