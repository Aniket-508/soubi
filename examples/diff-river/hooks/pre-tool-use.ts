import { defineHook } from "@soubi/runtime";

/**
 * Guardrail: block edits to lockfiles / CI config. A command handler, so it is
 * natively supported on Claude, Codex, and OpenCode alike.
 */
export default defineHook({
  event: "PreToolUse",
  matcher: "Edit|Write",
  handler: {
    type: "command",
    command:
      "node .diff-river/guard.mjs",
  },
  description: "Block edits to lockfiles and CI configuration.",
});
