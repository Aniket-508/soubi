---
name: soubi
description: Build portable coding-agent plugins with Soubi. Use when creating, editing, debugging, checking, building, installing, or extending a Soubi plugin.
---

# soubi

Soubi is a filesystem-first framework for portable coding-agent plugins. A plugin is a directory on disk—its instructions, skills, commands, agents, hooks, tools, assets, and scripts are files—and Soubi compiles that source into each target harness's native format.

## Source of truth

Use documentation that matches the Soubi version in the project.

When working in the Soubi repository, start with:

```text
docs/content/docs/index.mdx
```

Read the relevant guide under `docs/content/docs/` before changing plugin code. For an installed dependency, start with:

```text
node_modules/soubi/README.md
node_modules/soubi/package.json
```

The package README links to the complete guides and the package metadata identifies the installed version.

If Soubi is not installed yet, install it with `npm install soubi` or scaffold a plugin with `npx soubi@latest init <plugin-name>`, then read the generated project and linked documentation before editing it.
