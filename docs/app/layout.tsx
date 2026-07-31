import { Analytics } from "@vercel/analytics/next";
import { RootProvider } from "fumadocs-ui/provider/next";
import { Geist, Geist_Mono } from "next/font/google";

import { JsonLdScripts } from "@/seo/json-ld";

import "./global.css";

export { getBaseMetadata as generateMetadata } from "@/seo/metadata";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

const Layout = ({ children }: LayoutProps<"/">) => (
  <html
    lang="en"
    className={`${geist.variable} ${geistMono.variable}`}
    suppressHydrationWarning
  >
    <head>
      <JsonLdScripts />
    </head>
    <body className="flex min-h-screen flex-col">
      <RootProvider>{children}</RootProvider>
      <Analytics />
    </body>
  </html>
);

export default Layout;
