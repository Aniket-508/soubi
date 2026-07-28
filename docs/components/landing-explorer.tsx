"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

const humanCommand = "npx soubi@latest init my-plugin";
const agentCommand = "Read /llms.txt and add Soubi to this project.";

const files = [
  {
    code: [
      "# Plugin instructions",
      "",
      "Review every change for correctness,",
      "security, and maintainability.",
    ],
    description:
      "Always-on instructions compile into each harness's native instruction file.",
    label: "AGENTS.md",
    optional: false,
  },
  {
    code: [
      'import { defineConfig } from "soubi";',
      "",
      "export default defineConfig({",
      '  id: "my-plugin",',
      '  description: "Review changes",',
      '  version: "0.1.0",',
      "});",
    ],
    description:
      "Plugin identity and harness-specific defaults live in one typed config.",
    label: "plugin.config.ts",
    optional: true,
  },
  {
    code: [
      "---",
      "name: review",
      "description: Review a patch",
      "---",
      "",
      "Inspect the diff, run focused checks,",
      "and report findings by severity.",
    ],
    description:
      "Skills are focused Markdown playbooks with open frontmatter and adjacent assets.",
    label: "skills/review/",
    optional: true,
  },
  {
    code: [
      'import { defineCommand } from "soubi";',
      "",
      "export default defineCommand({",
      '  name: "commit",',
      '  description: "Prepare a clean commit",',
      '  instructions: "Review $ARGUMENTS",',
      "});",
    ],
    description:
      "Typed commands become native prompts, workflows, or slash commands.",
    label: "commands/",
    optional: true,
  },
  {
    code: [
      'import { defineAgent } from "soubi";',
      "",
      "export default defineAgent({",
      '  name: "reviewer",',
      '  description: "Review pull requests",',
      '  instructions: "Find real defects.",',
      "});",
    ],
    description:
      "Specialist agents compile to native subagent formats where available.",
    label: "agents/",
    optional: true,
  },
  {
    code: [
      'import { defineHook } from "soubi";',
      "",
      "export default defineHook({",
      '  event: "PreToolUse",',
      '  handler: { type: "command",',
      '    command: "./scripts/check.sh" },',
      "});",
    ],
    description:
      "Lifecycle hooks become declarative configuration or generated callbacks.",
    label: "hooks/",
    optional: true,
  },
  {
    code: [
      'import { defineTools } from "soubi";',
      "",
      "export default defineTools([{",
      '  name: "inspect_diff",',
      '  description: "Read the current diff",',
      '  inputSchema: { type: "object" },',
      '  execute: () => "ready",',
      "}]);",
    ],
    description:
      "Executable tools become native extensions or dependency-light MCP servers.",
    label: "tools.ts",
    optional: true,
  },
] as const;

export const AudienceInstall = function AudienceInstall() {
  const [audience, setAudience] = useState<"agent" | "human">("human");
  const [copied, setCopied] = useState(false);
  const command = audience === "human" ? humanCommand : agentCommand;

  const copy = async () => {
    const copyText =
      audience === "agent"
        ? `Read ${window.location.origin}/llms.txt and add Soubi to this project.`
        : humanCommand;

    await navigator.clipboard.writeText(copyText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="soubi-audience">
      <div aria-label="Installation audience" className="soubi-audience-tabs">
        <button
          aria-pressed={audience === "human"}
          onClick={() => setAudience("human")}
          type="button"
        >
          For humans
        </button>
        <i aria-hidden="true" />
        <button
          aria-pressed={audience === "agent"}
          onClick={() => setAudience("agent")}
          type="button"
        >
          For agents
        </button>
      </div>

      <div className="soubi-command-pill">
        <span aria-hidden="true">{audience === "human" ? "$" : "›"}</span>
        <code>{command}</code>
        <button
          aria-label={copied ? "Copied" : "Copy command"}
          onClick={copy}
          type="button"
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </button>
      </div>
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
