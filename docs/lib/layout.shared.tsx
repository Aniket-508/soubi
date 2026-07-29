import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import Image from "next/image";

import { appName, gitConfig } from "./shared";

export const baseOptions = (): BaseLayoutProps => ({
  githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  links: [
    {
      active: "nested-url",
      text: "Docs",
      url: "/docs",
    },
    {
      text: "Architecture",
      url: "/docs/architecture",
    },
    {
      text: "Harnesses",
      url: "/docs/harnesses",
    },
  ],
  nav: {
    title: (
      <span className="soubi-nav-brand flex items-center gap-2">
        <Image
          alt=""
          aria-hidden="true"
          className="size-6 dark:invert"
          height={24}
          src="/soubi.svg"
          width={24}
        />
        {appName}
      </span>
    ),
  },
});
