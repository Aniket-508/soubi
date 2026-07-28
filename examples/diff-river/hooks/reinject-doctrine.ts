import { defineHook } from "@soubi/runtime";

export default defineHook({
  description: "Print the diff-river doctrine so it survives compaction.",
  event: "SessionStart",
  handler: {
    command: `root="\${SOUBI_PLUGIN_ROOT:-.}"; for file in AGENTS.md CLAUDE.md GEMINI.md .github/copilot-instructions.md; do if [ -f "$root/$file" ]; then cat "$root/$file"; break; fi; done`,
    type: "command",
  },
  id: "reinject-doctrine",
});
