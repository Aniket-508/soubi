import type { HarnessAdapter } from "./types.js";

const registry = new Map<string, HarnessAdapter>();

export function registerHarness(adapter: HarnessAdapter): HarnessAdapter {
  registry.set(adapter.id, adapter);
  return adapter;
}

export function registeredHarnesses(): HarnessAdapter[] {
  return [...registry.values()];
}
