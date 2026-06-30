import { makeStubAdapter } from "@soubi/core";

/**
 * Pi stub. Pi has no declarative hook config and (critically) no subagent
 * primitive — so for any multi-agent plugin its `agent` capability is
 * `unsupported-hard` in `@soubi/core`, and such plugins are excluded from Pi
 * builds with a named reason rather than shipping a broken shell. Hooks/tools
 * would be codegen'd as TypeScript extensions once `emit()` lands.
 */
export const piAdapter = makeStubAdapter(
  "pi",
  "Pi",
  "emit() not implemented yet; note Pi has no subagent primitive (codegen-only).",
);

export default piAdapter;
