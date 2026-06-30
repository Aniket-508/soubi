import type { HarnessAdapter, HarnessId } from "@soubi/core";
import { claudeAdapter } from "@soubi/adapter-claude";
import { codexAdapter } from "@soubi/adapter-codex";
import { opencodeAdapter } from "@soubi/adapter-opencode";
import { geminiAdapter } from "@soubi/adapter-gemini";
import { cursorAdapter } from "@soubi/adapter-cursor";
import { copilotAdapter } from "@soubi/adapter-copilot";
import { piAdapter } from "@soubi/adapter-pi";

/** The full adapter registry, in a stable display order. */
export const ADAPTERS: HarnessAdapter[] = [
  claudeAdapter,
  codexAdapter,
  opencodeAdapter,
  geminiAdapter,
  cursorAdapter,
  copilotAdapter,
  piAdapter,
];

export const ADAPTER_BY_ID: Record<HarnessId, HarnessAdapter> = Object.fromEntries(
  ADAPTERS.map((a) => [a.id, a]),
) as Record<HarnessId, HarnessAdapter>;

/** Default project-relative install dir for each harness. */
export const INSTALL_DIRS: Record<HarnessId, string> = {
  claude: ".claude",
  codex: ".codex",
  opencode: ".opencode",
  gemini: ".gemini",
  cursor: ".cursor",
  copilot: ".github/copilot",
  pi: ".pi",
};
