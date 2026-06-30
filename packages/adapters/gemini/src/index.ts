import { makeStubAdapter } from "@soubi/core";

/**
 * Gemini CLI stub. Its capability map (distinct BeforeTool/AfterTool vocabulary
 * + observability-only events) already lives in `@soubi/core`; only `emit()` is
 * pending. Until then, builds targeting Gemini are cleanly excluded.
 */
export const geminiAdapter = makeStubAdapter(
  "gemini",
  "Gemini CLI",
  "emit() not implemented yet (capability map is defined; adapter pending).",
);

export default geminiAdapter;
