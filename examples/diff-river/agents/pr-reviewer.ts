import { defineAgent, defineHook } from "@soubi/runtime";

export default defineAgent({
  name: "pr-reviewer",
  description: "Reviews application source changes for correctness and style.",
  model: "sonnet",
  allowedTools: ["Read", "Grep", "Bash"],
  filePatterns: ["src/**/*.ts", "src/**/*.tsx", "app/**/*"],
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
