import type { Metadata } from "next";
import { headers } from "next/headers";

import { LINKS } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

export const getSiteUrl = async () => {
  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get("x-forwarded-host");
  const host = (forwardedHost ?? requestHeaders.get("host") ?? "localhost:3000")
    .split(",")[0]
    .trim();
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
  const protocol =
    forwardedProtocol?.split(",")[0].trim() ??
    (host.startsWith("localhost") ? "http" : "https");

  return new URL(`${protocol}://${host}`);
};

export const getBaseMetadata = async (): Promise<Metadata> => {
  const metadataBase = await getSiteUrl();

  return {
    alternates: {
      canonical: ROUTES.HOME,
    },
    authors: [{ name: SITE.AUTHOR, url: LINKS.ANIKET }],
    creator: SITE.AUTHOR,
    description: SITE.DESCRIPTION,
    keywords: [...SITE.KEYWORDS],
    metadataBase,
    openGraph: {
      description: SITE.DESCRIPTION,
      images: [
        {
          alt: SITE.TITLE,
          height: 1024,
          url: ROUTES.OG_IMAGE,
          width: 1536,
        },
      ],
      locale: SITE.LOCALE,
      siteName: SITE.NAME,
      title: SITE.TITLE,
      type: "website",
      url: ROUTES.HOME,
    },
    publisher: SITE.ORGANIZATION,
    title: {
      default: SITE.TITLE,
      template: `%s | ${SITE.NAME}`,
    },
    twitter: {
      card: "summary_large_image",
      creator: SITE.X_HANDLE,
      description: SITE.DESCRIPTION,
      images: [ROUTES.OG_IMAGE],
      title: SITE.TITLE,
    },
  };
};

interface PageMetadataOptions {
  absoluteTitle?: boolean;
  description: string;
  image?: string;
  path: string;
  title: string;
}

export const createPageMetadata = ({
  absoluteTitle = false,
  description,
  image = ROUTES.OG_IMAGE,
  path,
  title,
}: PageMetadataOptions): Metadata => ({
  alternates: {
    canonical: path,
  },
  description,
  openGraph: {
    description,
    images: [{ alt: title, url: image }],
    title,
    type: "website",
    url: path,
  },
  title: absoluteTitle ? { absolute: title } : title,
  twitter: {
    card: "summary_large_image",
    description,
    images: [image],
    title,
  },
});
