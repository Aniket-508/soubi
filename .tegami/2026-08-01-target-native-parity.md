---
packages:
  "soubi": patch
---

## Reproduce target-native marketplace artifacts

Support harness-scoped plugin files, configurable MCP document wrappers, and
per-server harness fields. Codex manifests now accept the same target metadata
override model as other marketplace adapters, enabling one source definition
to match the pinned official Linear plugins for Claude Code, Codex, and Cursor.

Claude builds can map portable skills back to publisher-defined plugin paths
and preserve raw manifest, marketplace, and skill Markdown bytes for exact
parity with pinned publisher artifacts. Quoted frontmatter escapes and
multiline strings also round-trip without visible backslashes or truncated
content.
