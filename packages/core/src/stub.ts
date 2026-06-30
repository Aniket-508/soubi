/**
 * Factory for placeholder adapters.
 *
 * The spec ships two-plus fully-implemented adapters and stubs the rest. A stub
 * is a real `HarnessAdapter` that compiles and runs but emits a single
 * `unsupported-hard` failure, so the target is cleanly **excluded** from the
 * build with a named reason — rather than silently shipping a hollow shell.
 *
 * Each stub still carries the harness's real capability data (in
 * `capabilities.ts`), so promoting it to a full adapter later is purely
 * additive: implement `emit()` against the already-declared capability rows.
 */

import { failHard } from "./diagnostics.js";
import type { EmitResult, HarnessAdapter, HarnessId } from "./types.js";

export function makeStubAdapter(
  id: HarnessId,
  displayName: string,
  reason: string,
): HarnessAdapter {
  return {
    id,
    displayName,
    emit(plugin): EmitResult {
      return {
        files: [],
        warnings: [],
        failures: [
          failHard(
            id,
            "instructions",
            plugin.config.id,
            `${displayName} adapter is a stub: ${reason}`,
          ),
        ],
      };
    },
  };
}
