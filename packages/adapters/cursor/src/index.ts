import { makeStubAdapter } from "@soubi/core";

/**
 * Cursor stub. Its small edit-centric hook vocabulary
 * (onPreEdit/onPostEdit/onApprove + a Stop-like grind hook) is mapped in
 * `@soubi/core`; only `emit()` is pending.
 */
export const cursorAdapter = makeStubAdapter(
  "cursor",
  "Cursor",
  "emit() not implemented yet (capability map is defined; adapter pending).",
);

export default cursorAdapter;
