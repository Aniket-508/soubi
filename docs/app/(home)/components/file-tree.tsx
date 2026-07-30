import { highlight } from "fumadocs-core/highlight";
import { FolderOpen } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

import { FileTreeView } from "./file-tree-view";

const snippets = [
  {
    code: `# Plugin instructions

Review every change for correctness,
security, and maintainability.`,
    description:
      "An AGENTS.md file is a complete plugin. Write the instructions in Markdown, then build with Soubi.",
    fileName: "AGENTS.md",
    lang: "markdown",
    name: "AGENTS.md",
  },
  {
    code: `import { defineConfig } from "soubi";

export default defineConfig({
  id: "my-plugin",
  version: "1.0.0",
});`,
    description:
      "Add plugin.config.ts when you want typed identity, defaults, or harness-specific configuration.",
    fileName: "plugin.config.ts",
    lang: "typescript",
    name: "plugin.config.ts",
  },
  {
    code: `---
name: review
description: Review a patch
---

Inspect the diff, run focused checks,
and report findings by severity.`,
    description:
      "Skills are focused Markdown playbooks that stay beside their references, scripts, and supporting files.",
    fileName: "skills/review/SKILL.md",
    lang: "markdown",
    name: "skills/",
  },
  {
    code: `import { defineCommand } from "soubi";

export default defineCommand({
  name: "commit",
  description: "Prepare a clean commit",
  instructions: "Review $ARGUMENTS",
});`,
    description:
      "Typed commands become native prompts, workflows, or slash commands in each target harness.",
    fileName: "commands/commit.ts",
    lang: "typescript",
    name: "commands/",
  },
  {
    code: `import { defineAgent } from "soubi";

export default defineAgent({
  name: "reviewer",
  description: "Review pull requests",
  instructions: "Find real defects.",
});`,
    description:
      "Specialist agents compile to native subagent formats wherever the harness supports them.",
    fileName: "agents/reviewer.ts",
    lang: "typescript",
    name: "agents/",
  },
  {
    code: `import { defineHook } from "soubi";

export default defineHook({
  event: "PreToolUse",
  handler: {
    type: "command",
    command: "./scripts/check.sh",
  },
});`,
    description:
      "Lifecycle hooks become declarative configuration, callbacks, extensions, or explicit fallbacks.",
    fileName: "hooks/pre-tool-use.ts",
    lang: "typescript",
    name: "hooks/",
  },
  {
    code: `import { defineTools } from "soubi";

export default defineTools([{
  name: "inspect_diff",
  description: "Read the current diff",
  inputSchema: { type: "object" },
  execute: () => "ready",
}]);`,
    description:
      "Executable tools become native extensions or dependency-light MCP servers.",
    fileName: "tools.ts",
    lang: "typescript",
    name: "tools.ts",
  },
] as const;

const HighlightedPre = function HighlightedPre({
  children,
  ...props
}: ComponentProps<"pre">) {
  return (
    <pre
      {...props}
      className={cn(
        props.className,
        "line-numbers overflow-x-hidden rounded-none border-0 bg-transparent! px-0 py-4 text-gray-1000! text-sm [&_code]:grid [&_code]:w-full [&_code]:min-w-0 [&_.line]:whitespace-pre-wrap [&_.line]:[overflow-wrap:anywhere]"
      )}
    >
      {children}
    </pre>
  );
};

export const FileTree = async function FileTree() {
  const rendered = await Promise.all(
    snippets.map((snippet) =>
      highlight(snippet.code, {
        components: {
          pre: HighlightedPre,
        },
        defaultColor: false,
        lang: snippet.lang,
        themes: {
          dark: "github-dark",
          light: "github-light",
        },
      })
    )
  );

  const items = snippets.map((snippet, index) => ({
    code: rendered[index],
    description: snippet.description,
    fileName: snippet.fileName,
    name: snippet.name,
  }));

  return (
    <section className="px-4 pt-8 pb-24 font-sans">
      <FileTreeView
        heading={
          <div className="mx-auto max-w-5xl">
            <h2 className="text-center font-medium! text-heading-32 tracking-tighter text-gray-1000 sm:text-heading-40">
              Your{" "}
              <span className="relative -top-[0.08em] ml-1 inline-flex items-center gap-[0.16em] rounded-lg bg-gray-200 px-3 py-[0.04em] pr-4 align-baseline font-[450]!">
                <FolderOpen
                  aria-hidden="true"
                  className="size-[0.58em] text-gray-900"
                />
                plugin/
              </span>{" "}
              is a directory
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-center text-gray-900">
              An AGENTS.md file is all you need to begin. Skills, commands,
              agents, hooks, and tools are optional building blocks you add as
              the plugin grows.
            </p>
          </div>
        }
        items={items}
      />
    </section>
  );
};
