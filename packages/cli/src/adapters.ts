import { claudeAdapter } from "@soubi/adapter-claude";
import { codexAdapter } from "@soubi/adapter-codex";
import { copilotAdapter } from "@soubi/adapter-copilot";
import { cursorAdapter } from "@soubi/adapter-cursor";
import { geminiAdapter } from "@soubi/adapter-gemini";
import { opencodeAdapter } from "@soubi/adapter-opencode";
import { piAdapter } from "@soubi/adapter-pi";
import { windsurfAdapter } from "@soubi/adapter-windsurf";
import type { HarnessAdapter, HarnessId } from "@soubi/core";

export const ADAPTERS: HarnessAdapter[] = [
  claudeAdapter,
  codexAdapter,
  geminiAdapter,
  opencodeAdapter,
  cursorAdapter,
  copilotAdapter,
  windsurfAdapter,
  piAdapter,
];

export const ADAPTER_BY_ID: Record<HarnessId, HarnessAdapter> =
  Object.fromEntries(ADAPTERS.map((a) => [a.id, a])) as Record<
    HarnessId,
    HarnessAdapter
  >;

export const INSTALL_DIRS: Record<HarnessId, string> = {
  claude: ".claude",
  codex: ".codex",
  copilot: ".github/copilot",
  cursor: ".cursor",
  gemini: ".gemini",
  opencode: ".opencode",
  pi: ".pi",
  windsurf: ".windsurf",
};
