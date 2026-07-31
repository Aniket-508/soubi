import type { MetadataRoute } from "next";

import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

const robots = (): MetadataRoute.Robots => ({
  host: SITE.URL,
  rules: {
    allow: "/",
    disallow: "/api/",
    userAgent: "*",
  },
  sitemap: new URL(ROUTES.SITEMAP, SITE.URL).toString(),
});

export default robots;
