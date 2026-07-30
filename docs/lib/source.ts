import { docs } from "collections/server";
import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";

import { resolveAdapterIcon } from "@/components/adapter-icon";

import { docsContentRoute, docsImageRoute, docsRoute } from "./shared";

export const source = loader({
  baseUrl: docsRoute,
  icon: resolveAdapterIcon,
  plugins: [lucideIconsPlugin()],
  source: docs.toFumadocsSource(),
});

type Page = (typeof source)["$inferPage"];

const getPageAsset = (page: Page, baseRoute: string, fileName: string) => {
  const segments = [...page.slugs, fileName];

  return {
    segments,
    url: `${baseRoute}/${segments.join("/")}`,
  };
};

export const getPageImage = (page: Page) =>
  getPageAsset(page, docsImageRoute, "image.png");

export const getPageMarkdownUrl = (page: Page) =>
  getPageAsset(page, docsContentRoute, "content.md");

export const getLLMText = async (page: Page) => {
  const processed = await page.data.getText("processed");

  return `# ${page.data.title} (${page.url})

${processed}`;
};
