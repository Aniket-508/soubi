"use client";

import { useState } from "react";

const command = "pnpm soubi build --cwd ./my-plugin";

const files = [
  {
    code: [
      "# Plugin doctrine",
      "",
      "Review every change for correctness,",
      "security, and maintainability.",
    ],
    description:
      "Always-on instructions stay in Markdown and become each harness's native instruction file.",
    label: "AGENTS.md",
    optional: false,
  },
  {
    code: [
      "---",
      "name: diff-review",
      "description: Review a patch",
      "---",
      "",
      "Inspect the diff, run focused checks,",
      "and report findings by severity.",
    ],
    description:
      "Skills are focused playbooks with open frontmatter and adjacent resources.",
    label: "skills/",
    optional: true,
  },
  {
    code: [
      'import { defineCommand } from "@soubi/runtime";',
      "",
      "export default defineCommand({",
      '  name: "commit",',
      '  description: "Prepare a clean commit",',
      '  instructions: "Review $ARGUMENTS",',
      "});",
    ],
    description:
      "Typed commands become native prompts, workflows, or slash commands for each target.",
    label: "commands/",
    optional: true,
  },
  {
    code: [
      'import { defineAgent } from "@soubi/runtime";',
      "",
      "export default defineAgent({",
      '  name: "pr-reviewer",',
      '  description: "Review pull requests",',
      '  instructions: "Find actionable defects.",',
      "});",
    ],
    description:
      "Specialist agents compile to native subagent formats when the harness supports them.",
    label: "agents/",
    optional: true,
  },
  {
    code: [
      'import { defineHook } from "@soubi/runtime";',
      "",
      "export default defineHook({",
      '  event: "PreToolUse",',
      '  handler: { type: "command",',
      '    command: "./scripts/check.sh" },',
      "});",
    ],
    description:
      "Lifecycle hooks become declarative config or generated callbacks, depending on the harness.",
    label: "hooks/",
    optional: true,
  },
  {
    code: [
      'import { defineTools } from "@soubi/runtime";',
      "",
      "export default defineTools([{",
      '  name: "inspect_diff",',
      '  description: "Read the current diff",',
      '  inputSchema: { type: "object" },',
      '  execute: () => "...",',
      "}]);",
    ],
    description:
      "One tool handler becomes MCP glue or a native code-first extension automatically.",
    label: "tools.ts",
    optional: true,
  },
] as const;

export const CommandPill = function CommandPill() {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="soubi-command-pill">
      <span aria-hidden="true">$</span>
      <code>{command}</code>
      <button aria-label="Copy install command" onClick={copy} type="button">
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
};

export const LandingExplorer = function LandingExplorer() {
  const [active, setActive] = useState(0);
  const selected = files[active];

  return (
    <div className="soubi-explorer">
      <div className="soubi-explorer-sidebar">
        <div className="soubi-explorer-root">
          <span aria-hidden="true">⌑</span>
          <strong>my-plugin/</strong>
        </div>
        <div aria-label="Plugin files" role="tablist">
          {files.map((file, index) => (
            <button
              aria-controls="soubi-file-panel"
              aria-selected={active === index}
              className={active === index ? "is-active" : ""}
              id={`soubi-file-tab-${index}`}
              key={file.label}
              onClick={() => setActive(index)}
              role="tab"
              type="button"
            >
              <span>{file.label}</span>
              {file.optional && <small>optional</small>}
            </button>
          ))}
        </div>
      </div>

      <div
        aria-labelledby={`soubi-file-tab-${active}`}
        className="soubi-explorer-panel"
        id="soubi-file-panel"
        role="tabpanel"
      >
        <div className="soubi-explorer-panel-head">
          <strong>{selected.label}</strong>
        </div>
        <p>{selected.description}</p>
        <pre>
          <code>
            {selected.code.map((line, index) => (
              <span className="soubi-code-line" key={`${line}-${index}`}>
                <i>{index + 1}</i>
                <b>{line || " "}</b>
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
};
