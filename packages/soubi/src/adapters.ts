import { ampAdapter } from "./adapters/amp/index.js";
import { claudeAdapter } from "./adapters/claude/index.js";
import { codexAdapter } from "./adapters/codex/index.js";
import { copilotAdapter } from "./adapters/copilot/index.js";
import { cursorAdapter } from "./adapters/cursor/index.js";
import { droidAdapter } from "./adapters/droid/index.js";
import { geminiAdapter } from "./adapters/gemini/index.js";
import { hermesAdapter } from "./adapters/hermes/index.js";
import { kiroAdapter } from "./adapters/kiro/index.js";
import { opencodeAdapter } from "./adapters/opencode/index.js";
import { piAdapter } from "./adapters/pi/index.js";
import { windsurfAdapter } from "./adapters/windsurf/index.js";
import type { HarnessAdapter, HarnessId } from "./core/index.js";

export const ADAPTERS: HarnessAdapter[] = [
  claudeAdapter,
  codexAdapter,
  geminiAdapter,
  opencodeAdapter,
  cursorAdapter,
  copilotAdapter,
  windsurfAdapter,
  piAdapter,
  hermesAdapter,
  kiroAdapter,
  ampAdapter,
  droidAdapter,
];

export const ADAPTER_BY_ID: Record<HarnessId, HarnessAdapter> =
  Object.fromEntries(ADAPTERS.map((a) => [a.id, a])) as Record<
    HarnessId,
    HarnessAdapter
  >;

export const INSTALL_DIRS: Record<HarnessId, string> = {
  amp: ".",
  claude: ".claude",
  codex: ".codex",
  // These adapters emit complete repository-relative paths spanning the root
  // and multiple top-level directories, so their selected install root is ".".
  copilot: ".",
  cursor: ".",
  droid: ".factory",
  gemini: ".gemini",
  hermes: ".",
  kiro: ".",
  opencode: ".opencode",
  pi: ".pi",
  windsurf: ".",
};
