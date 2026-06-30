import { defineHook } from "@soubi/runtime";

/**
 * A *prompt*-type handler: it wants to inject guidance into the model on every
 * user prompt. No harness here executes prompt handlers as a hook input type,
 * so this deliberately demonstrates the `degrade` tier — Soubi folds the intent
 * into each target's instructions as manual guidance (and warns), instead of
 * silently dropping it.
 */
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
