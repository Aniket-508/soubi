import { ampAdapter } from "./adapters/amp/index.js";
import { antigravityAdapter } from "./adapters/antigravity/index.js";
import { claudeAdapter } from "./adapters/claude/index.js";
import { codexAdapter } from "./adapters/codex/index.js";
import { copilotAdapter } from "./adapters/copilot/index.js";
import { cursorAdapter } from "./adapters/cursor/index.js";
import { devinAdapter } from "./adapters/devin/index.js";
import { droidAdapter } from "./adapters/droid/index.js";
import { geminiAdapter } from "./adapters/gemini/index.js";
import { grokAdapter } from "./adapters/grok/index.js";
import { herdrAdapter } from "./adapters/herdr/index.js";
import { hermesAdapter } from "./adapters/hermes/index.js";
import { kiloAdapter } from "./adapters/kilo/index.js";
import { kimiAdapter } from "./adapters/kimi/index.js";
import { kiroAdapter } from "./adapters/kiro/index.js";
import { makiAdapter } from "./adapters/maki/index.js";
import { mastracodeAdapter } from "./adapters/mastracode/index.js";
import { ompAdapter } from "./adapters/omp/index.js";
import { opencodeAdapter } from "./adapters/opencode/index.js";
import { piAdapter } from "./adapters/pi/index.js";
import { qoderAdapter } from "./adapters/qoder/index.js";
import { windsurfAdapter } from "./adapters/windsurf/index.js";
import { CAPABILITIES } from "./core/capabilities.js";
import type { HarnessCapabilities } from "./core/capabilities.js";
import type { HarnessAdapter, HarnessId } from "./core/types.js";

export interface HarnessDefinition {
  adapter: HarnessAdapter;
  capabilities: HarnessCapabilities;
  id: HarnessId;
  installDir: string;
  jsonMergeContainers: Readonly<Record<string, string>>;
}

const defineHarness = (
  adapter: HarnessAdapter,
  installDir: string,
  jsonMergeContainers: Readonly<Record<string, string>> = {}
): HarnessDefinition => {
  const capabilities = CAPABILITIES[adapter.id];
  if (capabilities.harness !== adapter.id) {
    throw new Error(`inconsistent built-in harness definition: ${adapter.id}`);
  }
  return {
    adapter,
    capabilities,
    id: adapter.id,
    installDir,
    jsonMergeContainers,
  };
};

export const HARNESS_DEFINITIONS: readonly HarnessDefinition[] = [
  defineHarness(claudeAdapter, ".claude", { ".mcp.json": "mcpServers" }),
  defineHarness(codexAdapter, ".codex", { ".mcp.json": "mcpServers" }),
  defineHarness(geminiAdapter, ".gemini"),
  defineHarness(opencodeAdapter, ".opencode", { "opencode.json": "mcp" }),
  defineHarness(cursorAdapter, ".", {
    ".cursor/mcp.json": "mcpServers",
    "mcp.json": "mcpServers",
  }),
  defineHarness(copilotAdapter, "."),
  defineHarness(windsurfAdapter, "."),
  defineHarness(piAdapter, ".pi"),
  defineHarness(hermesAdapter, "."),
  defineHarness(kiroAdapter, ".", {
    ".kiro/settings/mcp.json": "mcpServers",
  }),
  defineHarness(ampAdapter, ".", {
    ".amp/settings.json": "amp.mcpServers",
  }),
  defineHarness(droidAdapter, ".factory", { "mcp.json": "mcpServers" }),
  defineHarness(ompAdapter, ".omp"),
  defineHarness(devinAdapter, "."),
  defineHarness(kimiAdapter, "."),
  defineHarness(qoderAdapter, ".", { ".mcp.json": "mcpServers" }),
  defineHarness(kiloAdapter, ".", { "kilo.json": "mcp" }),
  defineHarness(mastracodeAdapter, ".", {
    ".mastracode/mcp.json": "mcpServers",
  }),
  defineHarness(grokAdapter, "."),
  defineHarness(antigravityAdapter, "."),
  defineHarness(makiAdapter, ".config/maki"),
  defineHarness(herdrAdapter, "."),
];

export const ADAPTERS: HarnessAdapter[] = HARNESS_DEFINITIONS.map(
  ({ adapter }) => adapter
);

export const ADAPTER_BY_ID = Object.fromEntries(
  HARNESS_DEFINITIONS.map(({ adapter, id }) => [id, adapter])
) as Record<HarnessId, HarnessAdapter>;

export const HARNESS_BY_ID = Object.fromEntries(
  HARNESS_DEFINITIONS.map((definition) => [definition.id, definition])
) as Record<HarnessId, HarnessDefinition>;
