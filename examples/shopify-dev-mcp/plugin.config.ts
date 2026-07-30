import path from "node:path";

import { defineConfig, readDir } from "soubi";

const here = import.meta.dirname;

const config = defineConfig({
  author: { name: "Shopify" },
  description:
    "Shopify developer tools for Claude Code — search Shopify docs, generate and validate GraphQL, Liquid, and UI extension code",
  files: readDir(path.join(here, "assets"), { prefix: "assets" }),
  harnessDefaults: {
    claude: {
      includeStdioType: true,
    },
    cursor: {
      includeStdioType: true,
      manifest: {
        description:
          "Shopify developer tools for Cursor — search Shopify docs, generate and validate GraphQL, Liquid, and UI extension code",
        homepage: "https://shopify.dev/docs/apps/build/devmcp",
        logo: "../assets/shopify_glyph.svg",
        repository: "https://github.com/Shopify/shopify-plugins",
      },
      mcpPath: ".mcp.json",
    },
  },
  id: "shopify-plugin",
  marketplace: {
    keywords: [
      "shopify",
      "mcp",
      "graphql",
      "liquid",
      "storefront",
      "admin-api",
    ],
    license: "MIT",
  },
  mcpServers: {
    "shopify-mcp": {
      args: ["-y", "@shopify/dev-mcp@latest"],
      command: "npx",
    },
  },
  version: "1.0.0",
});

export default config;
