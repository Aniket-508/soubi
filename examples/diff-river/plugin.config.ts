import { defineConfig } from "@soubi/runtime";

/**
 * diff-river — a small but non-toy plugin modeled on alp-river's shape:
 * several specialist subagents, a doctrine file (AGENTS.md) re-injected at
 * session start, a file-pattern-gated reviewer, a tool-guard hook, and a skill
 * that ships a reference asset plus a custom frontmatter field.
 *
 * `harnesses` is intentionally omitted so the build targets *every* registered
 * adapter — proving the three implemented adapters build while the four stubs
 * are cleanly excluded with named reasons.
 */
export default defineConfig({
  id: "diff-river",
  description: "A multi-subagent diff-review pipeline that re-injects doctrine after compaction.",
  version: "0.1.0",
  author: "Soubi Examples",
  marketplace: {
    category: "code-review",
    keywords: ["diff", "review", "subagents"],
  },
});
