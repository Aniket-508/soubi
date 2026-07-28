import { defineHook } from "soubi";

export default defineHook({
  description: "Block edits to lockfiles and CI configuration.",
  event: "PreToolUse",
  handler: {
    command: "node .diff-river/guard.mjs",
    type: "command",
  },
  matcher: "Edit|Write",
});
