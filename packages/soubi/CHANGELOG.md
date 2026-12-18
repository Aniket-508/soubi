## soubi@0.0.2

### Reproduce target-native marketplace artifacts

Support harness-scoped plugin files, configurable MCP document wrappers, and
per-server harness fields. Codex manifests now accept the same target metadata
override model as other marketplace adapters, enabling one source definition
to match the pinned official Linear plugins for Claude Code, Codex, and Cursor.

Claude builds can map portable skills back to publisher-defined plugin paths
and preserve raw manifest, marketplace, and skill Markdown bytes for exact
parity with pinned publisher artifacts. Quoted frontmatter escapes and
multiline strings also round-trip without visible backslashes or truncated
content.

### Complete Codex hook event parity

Codex builds now emit command hooks for portable session-end, permission, compaction, and subagent lifecycle events.

## soubi@0.0.1

### Initial release

Soubi 0.0.1 is the first public release of the filesystem-first framework for portable agent plugins.

### Author once, ship natively

- Define instructions, skills, commands, specialist agents, hooks, MCP servers, executable tools, and companion assets in one inspectable plugin directory.
- Compile native artifacts for twenty-two coding-agent harnesses: Claude Code, Codex CLI, Gemini CLI, OpenCode, Cursor, GitHub Copilot, Windsurf, Pi, Hermes Agent, Kiro CLI, Amp, Factory Droid, OMP, Devin CLI, Kimi Code CLI, Qoder CLI, Kilo Code CLI, MastraCode, Grok CLI, Antigravity CLI, Maki, and Herdr.
- Resolve every feature and harness combination through explicit support, degradation, drop, or hard-failure behavior instead of emitting silent placeholders.

### From scaffold to safe installation

- Scaffold complete plugins with `soubi init`, then build, validate, watch, and inspect them with `build`, `check`, `dev`, `tools`, and `port`.
- Install and uninstall generated artifacts locally or globally while preserving shared configuration and user-owned content.
- Protect filesystem changes with path validation, collision detection, ownership tracking, transactional writes, rollback, and interrupted-operation recovery.
- Scaffold new built-in harness adapters for Soubi contributors with `add-harness`.

### Stable architecture and public contract

- Publish the CLI and authoring helpers from `soubi`, plus the focused `compileProject()` API from `soubi/compiler`; implementation-only core, adapter, discovery, and installation contracts remain private.
- Discover plugin sources into a versioned manifest with structured diagnostics before loading authored modules.
- Validate adapter paths and collisions before writing, and bundle executable tools into self-contained ESM that runs directly with Node.
- Derive built-in adapter and installation registries from harness descriptors, with tiered unit, adapter, integration, and transactional scenario suites.
- Provide a documented example plugin, harness-by-harness compatibility guidance, live documentation, and page-specific social preview images.
