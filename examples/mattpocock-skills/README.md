# Matt Pocock skills — portable Soubi example

This example reproduces the 22 skills published in Matt Pocock's [`mattpocock/skills`](https://github.com/mattpocock/skills) Claude Code plugin, then exercises Soubi's skill emitters for the other support-tier harnesses.

- Upstream commit: `2ab958093e83e0ec752e6c1c5932da465bf23e0c`
- Upstream release: `1.2.0`
- Upstream license: MIT (the notice is preserved in `LICENSE` and every build)
- Verified parity target: Claude Code
- Additional compilation targets: 19 support-tier skill harnesses
- Included content: all 22 skills declared by the upstream Claude plugin, with their supporting references, scripts, executable bits, and OpenAI metadata

This is an attributed compatibility example, not an official Matt Pocock distribution. The skills remain Matt's work and should be updated from the upstream repository. Soubi only supplies the portable packaging layer.

## Marketplace verification

Checked on 2026-07-31:

| Marketplace | Publisher listing | What this example claims |
| --- | --- | --- |
| Claude Code | Yes, through the upstream `mattpocock` marketplace | Byte-for-byte manifest, marketplace metadata, skill contents, resources, and license parity, plus exact paths and executable bits |
| Codex | No Matt Pocock plugin in the current public/configured OpenAI catalogs; upstream describes a native Codex plugin as roadmap work | Compilation coverage only; no publisher-parity claim |
| Cursor | No Matt Pocock plugin in the public [Cursor Marketplace](https://cursor.com/marketplace) | Compilation coverage only; no publisher-parity claim |

The absence of a publisher listing matters: a successful Soubi build proves that an adapter can emit an artifact, but only comparison with a real publisher artifact proves marketplace parity.

## Why the source layout is flat

The upstream Claude manifest groups skills beneath `engineering/` and `productivity/`. Soubi discovers the portable sources by globally unique skill name, so this example stores them flat. Its Claude adapter path mapping restores the upstream category paths in the generated plugin, making the Claude artifact byte-for-byte exact while keeping the same sources available to other adapters.

Maki and Herdr are omitted from this example's default targets because Soubi currently exposes skills there through degraded command/action fallbacks rather than a native Agent Skill surface. You can still request either target explicitly to inspect that fallback.

## Build it

From the repository root:

```bash
pnpm soubi check --cwd examples/mattpocock-skills
pnpm soubi build --cwd examples/mattpocock-skills
```

The generated native artifacts are written beneath `examples/mattpocock-skills/.soubi-out/`.

Run the parity and cross-harness coverage test with:

```bash
pnpm --filter soubi test test/integration/marketplace-parity.integration.test.ts
```
