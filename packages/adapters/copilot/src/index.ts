import { makeStubAdapter } from "@soubi/core";

/**
 * GitHub Copilot stub. Its event set (sessionStart/sessionEnd/
 * userPromptSubmitted/preToolUse/postToolUse/agentStop/subagentStop/
 * errorOccurred) is mapped in `@soubi/core`; only `emit()` is pending.
 */
export const copilotAdapter = makeStubAdapter(
  "copilot",
  "GitHub Copilot",
  "emit() not implemented yet (capability map is defined; adapter pending).",
);

export default copilotAdapter;
