---
packages:
  "group:soubi": minor
---

## Ship Soubi as one package

Publish the CLI, authoring runtime, compiler, core, and built-in adapters together as `soubi`, with stable subpath exports and no public `@soubi/*` dependencies.

Add `soubi init` so a complete portable plugin can be scaffolded, installed, and built from one `npx soubi@latest init` command.
