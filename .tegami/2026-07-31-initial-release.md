---
packages:
  "soubi": patch
---

## Initial release

Soubi 0.0.1 is the first public release of the filesystem-first framework for portable agent plugins.

### Author once, ship natively

- Define instructions, skills, commands, specialist agents, hooks, MCP servers, executable tools, and companion assets in one inspectable plugin directory.
- Compile native artifacts for twenty-two coding-agent harnesses: Claude Code, Codex CLI, Gemini CLI, OpenCode, Cursor, GitHub Copilot, Windsurf, Pi, Hermes Agent, Kiro CLI, Amp, Factory Droid, OMP, Devin CLI, Kimi Code CLI, Qoder CLI, Kilo Code CLI, MastraCode, Grok CLI, Antigravity CLI, Maki, and Herdr.
- Resolve every feature and harness combination through explicit support, degradation, drop, or hard-failure behavior instead of emitting silent placeholders.

### From scaffold to safe installation

- Scaffold complete plugins with `soubi init`, then build, validate, watch, and inspect them with `build`, `check`, `dev`, `tools`, and `port`.
- Install and uninstall generated artifacts locally or globally while preserving shared configuration and user-owned content.
- Protect filesystem changes with path validation, collision detection, ownership tracking, transactional writes, rollback, and interrupted-operation recovery.
- Add project-local harness adapters with `add-harness` without modifying Soubi core.

### One package with complete documentation

- Publish the CLI, authoring runtime, compiler, core, and all built-in adapters together as `soubi`, with public subpath exports for runtime, compiler, core, and adapter APIs.
- Provide a documented example plugin, harness-by-harness compatibility guidance, live documentation, and page-specific social preview images.
