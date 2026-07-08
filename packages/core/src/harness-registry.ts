import type { HarnessAdapter } from "./types.js";

const registry = new Map<string, HarnessAdapter>();

export const registerHarness = function registerHarness(
  adapter: HarnessAdapter
): HarnessAdapter {
  registry.set(adapter.id, adapter);
  return adapter;
};

export const registeredHarnesses =
  function registeredHarnesses(): HarnessAdapter[] {
    return [...registry.values()];
  };
