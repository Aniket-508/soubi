import { defineHook } from "soubi";

const hook = defineHook({
  event: "PreToolUse",
  handler: {
    command: `"\${PLUGIN_ROOT}/scripts/run" hook pre-tool-use lumen`,
    type: "command",
  },
  harness: {
    cursor: {
      enabled: false,
    },
  },
  matcher: "Grep|Bash",
});

export default hook;
