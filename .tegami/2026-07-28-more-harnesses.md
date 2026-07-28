---
packages:
  "group:soubi": minor
---

## Add Hermes, Kiro, Amp, and Factory Droid

Ship production adapters for four additional coding-agent harnesses, including native skills, commands, agents or delegation fallbacks, lifecycle hooks, MCP configuration, and executable tools.

## Preserve shared MCP configuration

Merge Amp, Kiro, and Droid MCP entries by server name during install and remove only Soubi-owned entries during uninstall. Hermes emits a safe global-config merge fragment instead of overwriting user YAML.

## Consolidate the package layout

Make `packages/soubi` the repository's only package. Core, compiler, runtime, and harness adapters live beneath its single `src/` root without private workspace manifests or independently linked package identities.

Keep the complete package test suite in the sibling `packages/soubi/test/` folder while the production TypeScript project typechecks only `src/**/*`.
