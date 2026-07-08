import { defineHook } from "@soubi/runtime";

export default defineHook({
  description: "Print the diff-river doctrine so it survives compaction.",
  event: "SessionStart",
  handler: {
    command: `cat "\${SOUBI_PLUGIN_ROOT:-.}/AGENTS.md"`,
    type: "command",
  },
  id: "reinject-doctrine",
});
