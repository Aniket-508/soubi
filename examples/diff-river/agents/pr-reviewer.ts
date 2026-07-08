import { defineAgent, defineHook } from "@soubi/runtime";

/**
 * The generalist reviewer. File-pattern gated to application source, and it
 * carries a component-level Stop hook (which Claude scopes to SubagentStop) to
 * emit a one-line summary when the reviewer finishes.
 */
export default defineAgent({
  name: "pr-reviewer",
  description: "Reviews application source changes for correctness and style.",
  model: "sonnet",
  allowedTools: ["Read", "Grep", "Bash"],
  filePatterns: ["src/**/*.ts", "src/**/*.tsx", "app/**/*"],
  // Per-harness override: OpenCode runs this specialist as a subagent with a
  // lower temperature for more deterministic reviews.
  harness: {
    opencode: { mode: "subagent", temperature: 0.1 },
  },
  hooks: [
    defineHook({
      event: "Stop",
      handler: {
        type: "command",
        command: "echo 'pr-reviewer: review complete' >> .diff-river/review.log",
      },
      description: "Log when the reviewer subagent finishes.",
    }),
  ],
  instructions: `You review non-security application code. Focus on correctness,
edge cases, and readability. Defer anything touching authentication, crypto, or
secrets to the security-auditor. Keep findings concrete and line-anchored.`,
});
