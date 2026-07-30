# Lumen marketplace parity

This example rebuilds Ory Lumen's declared Claude Code and Cursor plugin artifacts from one Soubi definition.

- Upstream: <https://github.com/ory/lumen>
- Pinned commit: `d0dee0efcc8235bf514217ecb12cdac2ed5213fa`
- Upstream license: Apache-2.0
- Compared artifacts: both manifests, both hook formats, Cursor MCP, skills, launcher scripts, and release-version metadata

The upstream repository's Go source and development-only files are not vendored. The parity test covers every file declared or consumed by its plugin manifests.

Run the focused parity check from the repository root:

```bash
pnpm --filter soubi test test/marketplace-parity.test.ts
```
