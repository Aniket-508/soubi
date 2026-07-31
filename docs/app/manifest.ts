import type { MetadataRoute } from "next";

import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

const manifest = (): MetadataRoute.Manifest => ({
  background_color: "#101010",
  description: SITE.DESCRIPTION,
  display: "standalone",
  icons: [
    {
      sizes: "any",
      src: "/icon.svg",
      type: "image/svg+xml",
    },
    {
      sizes: "180x180",
      src: "/apple-icon",
      type: "image/png",
    },
  ],
  name: SITE.TITLE,
  short_name: SITE.NAME,
  start_url: ROUTES.HOME,
  theme_color: "#101010",
});

export default manifest;
