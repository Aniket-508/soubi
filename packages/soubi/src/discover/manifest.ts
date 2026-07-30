export const SOURCE_MANIFEST_VERSION = 1;

export type SourceDefinitionKind = "agent" | "command" | "hook" | "skill";

export interface SourceReference {
  absolutePath: string;
  format: "directory" | "markdown" | "module";
  kind:
    | SourceDefinitionKind
    | "assets"
    | "config"
    | "instructions"
    | "mcp"
    | "tools";
  relativePath: string;
}

export interface SourceManifest {
  kind: "soubi/source-manifest";
  version: typeof SOURCE_MANIFEST_VERSION;
  rootDir: string;
  config?: SourceReference;
  instructions?: SourceReference;
  skills: SourceReference[];
  commands: SourceReference[];
  agents: SourceReference[];
  hooks: SourceReference[];
  tools?: SourceReference;
  mcp?: SourceReference;
  assets?: SourceReference;
}

export type DiscoveryDiagnosticSeverity = "error" | "warning";

export interface DiscoveryDiagnostic {
  code:
    | "source/duplicate-definition"
    | "source/duplicate-entry"
    | "source/load-failed"
    | "source/read-failed"
    | "source/root-missing";
  message: string;
  severity: DiscoveryDiagnosticSeverity;
  sourcePath: string;
}

export interface DiscoveryResult {
  diagnostics: DiscoveryDiagnostic[];
  manifest?: SourceManifest;
}

export class ProjectDiscoveryError extends Error {
  readonly diagnostics: DiscoveryDiagnostic[];

  constructor(diagnostics: DiscoveryDiagnostic[]) {
    super(diagnostics.map(({ message }) => message).join("\n"));
    this.name = "ProjectDiscoveryError";
    this.diagnostics = diagnostics;
  }
}
