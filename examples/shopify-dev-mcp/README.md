# Shopify Dev MCP marketplace parity

This example rebuilds the runtime plugin artifacts published by Shopify for Claude Code and Cursor from one Soubi definition.

- Upstream: <https://github.com/Shopify/shopify-plugins>
- Pinned commit: `5631b93b88759561fec321192b6b083dbf0a2fd2`
- Upstream license: MIT
- Compared artifacts: both plugin manifests, `.mcp.json`, and the Shopify glyph

Run the focused parity check from the repository root:

```bash
pnpm --filter soubi test test/marketplace-parity.test.ts
```
