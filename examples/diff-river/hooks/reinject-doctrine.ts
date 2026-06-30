import { defineHook } from "@soubi/runtime";

/**
 * Re-inject the doctrine file at session start (the alp-river pattern that
 * keeps doctrine alive across /compact). A command handler that prints AGENTS.md
 * → natively supported on every command-hook harness.
 */
export default defineHook({
  id: "reinject-doctrine",
  event: "SessionStart",
  handler: {
    type: "command",
    command: 'cat "${SOUBI_PLUGIN_ROOT:-.}/AGENTS.md"',
  },
  description: "Print the diff-river doctrine so it survives compaction.",
});
