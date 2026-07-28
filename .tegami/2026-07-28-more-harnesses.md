---
packages:
  "group:soubi": minor
---

## Expand Soubi to twenty-two harnesses

Ship production adapters for Hermes, Kiro, Amp, Factory Droid, OMP, Devin CLI, Kimi Code CLI, Qoder CLI, Kilo Code CLI, MastraCode, Grok CLI, Antigravity CLI, Maki, and Herdr, including native skills, commands, agents or honest delegation fallbacks, lifecycle hooks, MCP configuration, and executable tools.

Herdr receives a valid `herdr-plugin.toml` bundle with readable actions, while its unsupported LLM-plugin features are reported and dropped explicitly. The documentation also distinguishes Herdr's process state/session authority from each CLI's native plugin capabilities.

## Preserve shared MCP configuration

Merge Qoder, Kilo, MastraCode, Amp, Kiro, and Droid MCP entries by server name during install and remove only Soubi-owned entries during uninstall. Hermes emits a safe global-config merge fragment instead of overwriting user YAML.

## Consolidate the package layout

Make `packages/soubi` the repository's only package. Core, compiler, runtime, and harness adapters live beneath its single `src/` root without private workspace manifests or independently linked package identities.

Keep the complete package test suite in the sibling `packages/soubi/test/` folder while the production TypeScript project typechecks only `src/**/*`.
