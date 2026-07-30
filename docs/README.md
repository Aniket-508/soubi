# Soubi docs

The documentation site for [Soubi](https://soubi.vercel.app), built with [Fumadocs](https://fumadocs.dev) on Next.js.

## Develop

From the repo root:

```bash
pnpm docs:dev      # start the dev server
pnpm docs:build    # production build
```

Or with the workspace filter directly: `pnpm --filter docs dev`.

## Authoring content

- Pages live in `content/docs/*.mdx` (frontmatter: `title`, `description`).
- Sidebar order and section separators are controlled by `content/docs/meta.json`.
- Site branding (name, GitHub repo) lives in `lib/shared.ts`.
- MDX components available out of the box include `<Cards>`, `<Card>`, and `<Callout>` from `fumadocs-ui`.

The site also exposes `llms.txt` / `llms-full.txt` and per-page `content.md` routes so coding agents can consume the docs as plain text.
