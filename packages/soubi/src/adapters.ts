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
  ompAdapter,
  devinAdapter,
  kimiAdapter,
  qoderAdapter,
  kiloAdapter,
  mastracodeAdapter,
  grokAdapter,
  antigravityAdapter,
  makiAdapter,
  herdrAdapter,
];

export const ADAPTER_BY_ID: Record<HarnessId, HarnessAdapter> =
  Object.fromEntries(ADAPTERS.map((a) => [a.id, a])) as Record<
    HarnessId,
    HarnessAdapter
  >;

export const INSTALL_DIRS: Record<HarnessId, string> = {
  amp: ".",
  antigravity: ".",
  claude: ".claude",
  codex: ".codex",
  // These adapters emit complete repository-relative paths spanning the root
  // and multiple top-level directories, so their selected install root is ".".
  copilot: ".",
  cursor: ".",
  devin: ".",
  droid: ".factory",
  gemini: ".gemini",
  grok: ".",
  herdr: ".",
  hermes: ".",
  kilo: ".",
  kimi: ".",
  kiro: ".",
  maki: ".config/maki",
  mastracode: ".",
  omp: ".omp",
  opencode: ".opencode",
  pi: ".pi",
  qoder: ".",
  windsurf: ".",
};
