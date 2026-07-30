import Link from "next/link";

export const Footer = function Footer() {
  return (
    <footer className="border-t bg-background-100 px-4 py-5">
      <div className="mx-auto flex w-full flex-col items-center justify-between gap-3 text-gray-800 text-sm sm:flex-row">
        <p className="text-center sm:text-left">
          Built by{" "}
          <Link
            className="text-gray-1000 underline-offset-4 transition-colors hover:underline"
            href="https://www.aniketpawar.com/"
          >
            Aniket Pawar
          </Link>
          . The source code is available on{" "}
          <Link
            className="text-gray-900 underline-offset-4 transition-colors hover:text-gray-1000 hover:underline"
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
              className="text-gray-1000 underline-offset-4 transition-colors hover:underline"
              href="https://github.com/tarkaworks"
            >
              Tarka Works
            </Link>
          </span>
          <Link
            aria-label="Tarka Works on X"
            className="text-gray-1000 underline-offset-4 transition-colors hover:underline"
            href="https://x.com/tarkaworks"
          >
            X
          </Link>
        </p>
      </div>
    </footer>
  );
};
