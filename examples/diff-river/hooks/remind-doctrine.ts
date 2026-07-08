import { defineHook } from "@soubi/runtime";

export default defineHook({
  id: "remind-doctrine",
  event: "UserPromptSubmit",
  handler: {
    type: "prompt",
    prompt:
      "Before responding, re-read the diff-river doctrine and route the request to the correct specialist subagent.",
  },
  description: "Nudge the model to honor doctrine and route to specialists.",
  onUnsupported: "degrade",
});
