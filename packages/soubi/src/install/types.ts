import type { HarnessId, OutputFile } from "../core/index.js";

export interface InstallTargetInput {
  harness: HarnessId;
  displayName: string;
  dir: string;
  files: OutputFile[];
}

export interface InstallSummary {
  harness: HarnessId;
  displayName: string;
  dir: string;
  written: number;
  merged: number;
  removed: number;
}

export interface UninstallSummary {
  harness: HarnessId;
  dir: string;
  removed: number;
  preserved: number;
}
