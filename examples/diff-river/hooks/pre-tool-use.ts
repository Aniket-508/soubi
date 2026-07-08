import { defineHook } from "@soubi/runtime";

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
