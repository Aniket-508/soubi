import { defineCommand } from "@soubi/runtime";

export default defineCommand({
  description: "Draft a Conventional Commit message for the staged diff.",
  argumentHint: "[--amend]",
  allowedTools: ["Bash", "Read"],
  // Per-harness override: pin this command to a cheaper model on Claude.
  harness: {
    claude: { model: "haiku" },
  },
  instructions: `Inspect the staged changes with \`git diff --cached\` and draft a
Conventional Commits message:

1. Determine the type (feat/fix/refactor/docs/test/chore).
2. Write a concise subject (<= 72 chars), imperative mood.
3. Add a body explaining the *why*, not the *what*.

Do not commit automatically — print the message for the user to confirm.`,
});
