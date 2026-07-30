import type { PortablePlugin } from "../core/types.js";
import type { DiscoveryDiagnostic } from "./manifest.js";

interface NamedSource {
  name: string;
  sourcePath?: string;
}

const duplicateDiagnostics = (
  label: string,
  entries: NamedSource[],
  rootDir: string
): DiscoveryDiagnostic[] => {
  const seen = new Map<string, NamedSource>();
  const diagnostics: DiscoveryDiagnostic[] = [];
  for (const entry of entries) {
    const previous = seen.get(entry.name);
    if (previous) {
      diagnostics.push({
        code: "source/duplicate-definition",
        message: `duplicate ${label} name ${JSON.stringify(entry.name)} from ${previous.sourcePath ?? rootDir} and ${entry.sourcePath ?? rootDir}`,
        severity: "error",
        sourcePath: entry.sourcePath ?? rootDir,
      });
    } else {
      seen.set(entry.name, entry);
    }
  }
  return diagnostics;
};

export const validatePortablePlugin = (
  plugin: PortablePlugin
): DiscoveryDiagnostic[] => [
  ...duplicateDiagnostics("skill", plugin.skills, plugin.rootDir),
  ...duplicateDiagnostics("command", plugin.commands, plugin.rootDir),
  ...duplicateDiagnostics("agent", plugin.agents, plugin.rootDir),
  ...duplicateDiagnostics(
    "hook",
    plugin.hooks.map(({ id, scopeAgent, sourcePath }) => ({
      name: scopeAgent ? `${scopeAgent}:${id}` : id,
      sourcePath,
    })),
    plugin.rootDir
  ),
  ...duplicateDiagnostics("tool", plugin.tools, plugin.rootDir),
  ...duplicateDiagnostics(
    "MCP server",
    plugin.mcpServers.map(({ name }) => ({ name })),
    plugin.rootDir
  ),
  ...duplicateDiagnostics(
    "asset destination",
    plugin.assets.map(({ relativePath: name, sourcePath }) => ({
      name,
      sourcePath,
    })),
    plugin.rootDir
  ),
];
