import { ImageResponse } from "next/og";

import { OgImage, OG_IMAGE_SIZE } from "@/components/og-image";
import { SITE } from "@/constants/site";

export const revalidate = false;

export const GET = () =>
  new ImageResponse(
    <OgImage description="Next.js for agent plugins." title={SITE.NAME} />,
    OG_IMAGE_SIZE
  );
