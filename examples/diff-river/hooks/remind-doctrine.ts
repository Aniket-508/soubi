import { defineHook } from "@soubi/runtime";

export default defineHook({
  description: "Nudge the model to honor doctrine and route to specialists.",
  event: "UserPromptSubmit",
  handler: {
    prompt:
      "Before responding, re-read the diff-river doctrine and route the request to the correct specialist subagent.",
    type: "prompt",
  },
  id: "remind-doctrine",
  onUnsupported: "degrade",
});
