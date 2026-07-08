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
