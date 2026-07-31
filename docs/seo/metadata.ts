import type { Metadata } from "next";

import { LINKS } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

export const getSiteUrl = () => new URL(SITE.URL);

export const getBaseMetadata = (): Metadata => {
  const metadataBase = getSiteUrl();

  return {
    alternates: {
      canonical: ROUTES.HOME,
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: SITE.NAME,
    },
    applicationName: SITE.NAME,
    authors: [{ name: SITE.AUTHOR, url: LINKS.ANIKET }],
    category: "developer tools",
    creator: SITE.AUTHOR,
    description: SITE.DESCRIPTION,
    keywords: [...SITE.KEYWORDS],
    manifest: ROUTES.MANIFEST,
    metadataBase,
    openGraph: {
      description: SITE.DESCRIPTION,
      images: [
        {
          alt: SITE.TITLE,
          height: 630,
          url: ROUTES.OG_IMAGE,
          width: 1200,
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
