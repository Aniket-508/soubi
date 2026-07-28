import type { HarnessAdapter } from "./types.js";

export type RegisteredHarnessAdapter = Omit<HarnessAdapter, "id"> & {
  id: string;
};

const registry = new Map<string, RegisteredHarnessAdapter>();

export const registerHarness = function registerHarness<
  Adapter extends RegisteredHarnessAdapter,
>(adapter: Adapter): Adapter {
  registry.set(adapter.id, adapter);
  return adapter;
};

export const registeredHarnesses =
  function registeredHarnesses(): HarnessAdapter[] {
    return [...registry.values()] as HarnessAdapter[];
  };
