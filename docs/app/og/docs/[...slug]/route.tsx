import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { OgImage, OG_IMAGE_SIZE } from "@/components/og-image";
import { SITE } from "@/constants/site";
import { getPageImage, source } from "@/lib/source";

export const revalidate = false;

export const GET = async (
  _req: Request,
  { params }: RouteContext<"/og/docs/[...slug]">
) => {
  const { slug } = await params;
  const page = source.getPage(slug.slice(0, -1));
  if (!page) {
    notFound();
  }

  return new ImageResponse(
    <OgImage
      description={page.data.description ?? SITE.DESCRIPTION}
      title={page.data.title}
    />,
    OG_IMAGE_SIZE
  );
};

export const generateStaticParams = () =>
  source.getPages().map((page) => ({
    lang: page.locale,
    slug: getPageImage(page).segments,
  }));
