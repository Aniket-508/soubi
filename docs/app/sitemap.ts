import type { MetadataRoute } from "next";

import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { source } from "@/lib/source";

const sitemap = (): MetadataRoute.Sitemap => [
  {
    changeFrequency: "weekly",
    priority: 1,
    url: new URL(ROUTES.HOME, SITE.URL).toString(),
  },
  ...source.getPages().map((page) => ({
    changeFrequency: "weekly" as const,
    priority: page.url === ROUTES.DOCS ? 0.9 : 0.7,
    url: new URL(page.url, SITE.URL).toString(),
  })),
];

export default sitemap;
