import { defineAgent } from "@soubi/runtime";

export default defineAgent({
  allowedTools: ["Bash", "Read"],
  description: "Runs and triages the test suite for changed code paths.",
  filePatterns: ["**/*.test.ts", "**/*.spec.ts", "test/**/*"],
  instructions: `Identify the tests covering the changed code, run them, and
report failures with the minimal reproducing command. If coverage is missing
for a changed path, say so explicitly rather than assuming it is fine.`,
  model: "inherit",
  name: "test-runner",
});
