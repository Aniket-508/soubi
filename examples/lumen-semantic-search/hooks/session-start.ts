import { defineHook } from "soubi";

const hook = defineHook({
  event: "SessionStart",
  handler: {
    command: `"\${PLUGIN_ROOT}/scripts/run" hook session-start lumen --host claude`,
    type: "command",
  },
  harness: {
    cursor: {
      command: `"\${PLUGIN_ROOT}/scripts/run" hook session-start lumen --host cursor`,
      matcher: null,
    },
  },
  matcher: "startup|resume|clear|compact",
});

export default hook;
