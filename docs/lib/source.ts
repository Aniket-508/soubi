import { docs } from "collections/server";
import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";

import { resolveAdapterIcon } from "@/components/icons";
import { ROUTES } from "@/constants/routes";

export const source = loader({
  baseUrl: ROUTES.DOCS,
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
  getPageAsset(page, ROUTES.DOCS_IMAGE, "image.png");

export const getPageMarkdownUrl = (page: Page) =>
  getPageAsset(page, ROUTES.DOCS_CONTENT, "content.md");

export const getLLMText = async (page: Page) => {
  const processed = await page.data.getText("processed");

  return `# ${page.data.title} (${page.url})

${processed}`;
};
