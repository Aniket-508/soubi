/**
 * A tiny runtime registry so extra harness adapters can be plugged in without
 * editing the CLI's static registry. A project can drop a `soubi.adapters.ts`
 * that imports its adapter(s) and calls `registerHarness(...)`; the CLI loads
 * that file and merges the result into its built-in adapter list.
 */

import type { HarnessAdapter } from "./types.js";

const registry = new Map<string, HarnessAdapter>();

/** Register (or replace) a harness adapter at runtime. Returns the adapter. */
export function registerHarness(adapter: HarnessAdapter): HarnessAdapter {
  registry.set(adapter.id, adapter);
  return adapter;
}

/** All adapters registered via `registerHarness`. */
export function registeredHarnesses(): HarnessAdapter[] {
  return [...registry.values()];
}

export function clearRegisteredHarnesses(): void {
  registry.clear();
}
