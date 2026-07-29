import Link from "next/link";

export const Footer = function Footer() {
  return (
    <footer className="border-t bg-background-100 px-4 py-5 md:px-6">
      <div className="mx-auto flex max-w-[1448px] flex-col items-center justify-between gap-3 text-gray-800 text-sm sm:flex-row">
        <p className="text-center sm:text-left">
          Built by <span className="text-gray-1000">Aniket Pawar</span>. The
          source code is available on{" "}
          <Link
            className="text-gray-900 underline-offset-4 transition-colors hover:text-gray-1000 hover:underline"
            href="https://github.com/tarkaworks/soubi"
          >
            GitHub
          </Link>
          .
        </p>
        <p className="shrink-0 text-center sm:text-right">2026 Tarka Works</p>
      </div>
    </footer>
  );
};
