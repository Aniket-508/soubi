import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";

import "./global.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const generateMetadata =
  async function generateMetadata(): Promise<Metadata> {
    const requestHeaders = await headers();
    const forwardedHost = requestHeaders.get("x-forwarded-host");
    const host = (
      forwardedHost ??
      requestHeaders.get("host") ??
      "localhost:3000"
    )
      .split(",")[0]
      .trim();
    const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
    const protocol =
      forwardedProtocol?.split(",")[0].trim() ??
      (host.startsWith("localhost") ? "http" : "https");
    const metadataBase = new URL(`${protocol}://${host}`);
    const description =
      "Author one agent plugin as a folder of files, then compile it into native artifacts for twenty-two coding-agent harnesses.";

    return {
      description,
      metadataBase,
      openGraph: {
        description,
        images: [
          {
            alt: "Soubi — the framework for agent plugins",
            height: 1024,
            url: "/soubi-og.png",
            width: 1536,
          },
        ],
        title: "Soubi — The framework for agent plugins",
        type: "website",
      },
      title: {
        default: "Soubi — The framework for agent plugins",
        template: "%s · Soubi",
      },
      twitter: {
        card: "summary_large_image",
        description,
        images: ["/soubi-og.png"],
        title: "Soubi — The framework for agent plugins",
      },
    };
  };

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="flex flex-col min-h-screen">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
