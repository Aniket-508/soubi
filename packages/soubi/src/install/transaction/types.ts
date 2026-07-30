export type ExpectedFileState =
  | { exists: false }
  | { exists: true; hash: string; mode: number };

export interface TransactionMutation {
  logicalPath: string;
  absolutePath: string;
  expected: ExpectedFileState;
  after: { contents: Buffer; mode: number } | null;
}

export interface TransactionPhase {
  phase: string;
  logicalPath?: string;
  index?: number;
}

export interface TransactionOptions {
  onPhase?: (event: TransactionPhase) => void | Promise<void>;
}

export interface InstallLock {
  token: string;
  lockPath: string;
  claimedStalePath?: string;
  claimedStaleToken?: string;
}
