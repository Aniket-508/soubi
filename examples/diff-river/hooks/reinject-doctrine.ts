import { defineHook } from "@soubi/runtime";

export default defineHook({
  id: "reinject-doctrine",
  event: "SessionStart",
  handler: {
    type: "command",
    command: 'cat "${SOUBI_PLUGIN_ROOT:-.}/AGENTS.md"',
  },
  description: "Print the diff-river doctrine so it survives compaction.",
});
