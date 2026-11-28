# Linear marketplace parity

This example compiles one Linear MCP definition into the native plugins currently published for Claude Code, Codex, and Cursor. Its conformance test compares every generated path against pinned upstream snapshots, compares JSON structurally, and compares every non-JSON artifact byte-for-byte.

| Harness | Upstream | Pinned revision |
| --- | --- | --- |
| Claude Code | [`anthropics/claude-plugins-official`](https://github.com/anthropics/claude-plugins-official/tree/main/external_plugins/linear) | `50c7b0988de334490b910bdc931b965935f358a7` |
| Codex | [`openai/plugins`](https://github.com/openai/plugins/tree/main/plugins/linear) | `11c74d6ba24d3a6d48f54a194cd00ef3beea18f9` |
| Cursor | [`linear/cursor-plugin`](https://github.com/linear/cursor-plugin) | `c2c4cb2ab23206c9219b0dd31c9571e4c922faeb` |

The canonical MCP server supplies target-only wire fields through `harness`: Codex adds `oauth_resource`, Cursor adds `transport`, and each harness chooses whether its MCP document is wrapped in `mcpServers`. Codex-only app metadata, skill content, and artwork—and Cursor-only repository files—are declared as additive `harnessDefaults.<target>.files` because those artifacts have no counterpart in the other marketplaces.

Run the focused parity check from the repository root:

```bash
pnpm --filter soubi exec tsx --test test/integration/marketplace-parity.integration.test.ts
```
