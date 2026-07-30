import Link from "next/link";

import { XIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { LINKS } from "@/constants/links";
import { SITE } from "@/constants/site";

const footerLinkClassName =
  "text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const footerLeftLinkClassName = `${footerLinkClassName} underline`;

export const Footer = () => (
  <footer className="border-border border-t bg-background py-5">
    <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col items-center justify-between gap-3 px-4 text-muted-foreground text-sm sm:flex-row">
      <p className="text-center sm:text-left">
        Built by{" "}
        <Link className={footerLeftLinkClassName} href={LINKS.ANIKET}>
          {SITE.AUTHOR}
        </Link>
        . The source code is available on{" "}
        <Link className={footerLeftLinkClassName} href={LINKS.GITHUB}>
          GitHub
        </Link>
        .
      </p>
      <p className="flex shrink-0 items-center justify-center gap-3 text-center sm:justify-end sm:text-right">
        <span>
          © {SITE.COPYRIGHT_YEAR}{" "}
          <Link className={footerLinkClassName} href={LINKS.TARKA_WORKS}>
            {SITE.ORGANIZATION}
          </Link>
        </span>
        <Button
          asChild
          className="text-muted-foreground hover:text-foreground"
          size="icon-sm"
          variant="ghost"
        >
          <Link aria-label="Tarka Works on X" href={LINKS.X}>
            <XIcon />
            <span className="sr-only">Tarka Works on X</span>
          </Link>
        </Button>
      </p>
    </div>
  </footer>
);
