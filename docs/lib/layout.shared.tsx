import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { SoubiIcon } from "@/components/icons";
import { LINKS } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

export const baseOptions = (): BaseLayoutProps => ({
  githubUrl: LINKS.GITHUB,
  links: [
    {
      active: "nested-url",
      text: "Docs",
      url: ROUTES.DOCS,
    },
    {
      text: "Architecture",
      url: ROUTES.ARCHITECTURE,
    },
    {
      text: "Compatibility",
      url: ROUTES.COMPATIBILITY,
    },
  ],
  nav: {
    title: (
      <span className="soubi-nav-brand flex items-center gap-2">
        <SoubiIcon className="size-6" />
        {SITE.NAME}
      </span>
    ),
  },
});
