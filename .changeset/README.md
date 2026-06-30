# Changesets

This folder holds [changesets](https://github.com/changesets/changesets) — small
markdown files describing version bumps for the publishable `@soubi/*` packages.

```bash
pnpm changeset            # author a changeset for your change
pnpm version-packages     # apply pending changesets, bump versions + changelogs
pnpm release              # build everything, then publish to npm
```

The `docs` app and the `diff-river` example are private and excluded from
versioning (see `config.json`). All `@soubi/*` packages are version-linked so
they release together.
