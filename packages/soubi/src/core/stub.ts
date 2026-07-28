import { failHard } from "./diagnostics.js";
import type { EmitResult, HarnessAdapter, HarnessId } from "./types.js";

export const makeStubAdapter = function makeStubAdapter(
  id: HarnessId,
  displayName: string,
  reason: string
): HarnessAdapter {
  return {
    displayName,
    emit(plugin): EmitResult {
      return {
        failures: [
          failHard(
            id,
            "instructions",
            plugin.config.id,
            `${displayName} adapter is a stub: ${reason}`
          ),
        ],
        files: [],
        warnings: [],
      };
    },
    id,
  };
};
