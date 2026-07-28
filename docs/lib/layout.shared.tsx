import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import Image from "next/image";

import { appName, gitConfig } from "./shared";

export const baseOptions = (): BaseLayoutProps => ({
  githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  links: [
    {
      active: "nested-url",
      on: "nav",
      text: "Docs",
      url: "/docs",
    },
    {
      on: "nav",
      text: "Architecture",
      url: "/docs/architecture",
    },
    {
      on: "nav",
      text: "Harnesses",
      url: "/docs/harnesses",
    },
  ],
  nav: {
    title: (
      <span className="flex items-center gap-2">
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
