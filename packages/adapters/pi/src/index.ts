import { makeStubAdapter } from "@soubi/core";

export const piAdapter = makeStubAdapter(
  "pi",
  "Pi",
  "emit() not implemented yet; note Pi has no subagent primitive (codegen-only).",
);

export default piAdapter;
