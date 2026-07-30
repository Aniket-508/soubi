import type { HarnessId, PortablePlugin } from "../../core/index.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const manifestOverrides = (
  plugin: PortablePlugin,
  harness: HarnessId
): Record<string, unknown> => {
  const manifest = plugin.config.harnessDefaults?.[harness]?.manifest;
  return isRecord(manifest) ? manifest : {};
};

export const pluginManifest = (
  plugin: PortablePlugin,
  harness: HarnessId
): Record<string, unknown> => ({
  description: plugin.config.description,
  name: plugin.config.id,
  version: plugin.config.version ?? "0.0.0",
  ...(plugin.config.author ? { author: plugin.config.author } : {}),
  ...plugin.config.marketplace,
  ...manifestOverrides(plugin, harness),
});
