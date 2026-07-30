import Link from "next/link";

import { Button } from "@/components/ui/button";

const footerLinkClassName =
  "text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const footerLeftLinkClassName = `${footerLinkClassName} underline`;

const XIcon = function XIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
};

export const Footer = function Footer() {
  return (
    <footer className="border-border border-t bg-background py-5">
      <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col items-center justify-between gap-3 px-4 text-muted-foreground text-sm sm:flex-row">
        <p className="text-center sm:text-left">
          Built by{" "}
          <Link
            className={footerLeftLinkClassName}
            href="https://www.aniketpawar.com/"
          >
            Aniket Pawar
          </Link>
          . The source code is available on{" "}
          <Link
            className={footerLeftLinkClassName}
            href="https://github.com/tarkaworks/soubi"
          >
            GitHub
          </Link>
          .
        </p>
        <p className="flex shrink-0 items-center justify-center gap-3 text-center sm:justify-end sm:text-right">
          <span>
            © 2026{" "}
            <Link
              className={footerLinkClassName}
              href="https://github.com/tarkaworks"
            >
              Tarka Works
            </Link>
          </span>
          <Button
            asChild
            className="text-muted-foreground hover:text-foreground"
            size="icon-sm"
            variant="ghost"
          >
            <Link aria-label="Tarka Works on X" href="https://x.com/tarkaworks">
              <XIcon />
              <span className="sr-only">Tarka Works on X</span>
            </Link>
          </Button>
        </p>
      </div>
    </footer>
  );
};
