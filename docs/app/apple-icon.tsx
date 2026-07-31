import { ImageResponse } from "next/og";

import { Logo } from "@/components/logo";

export const size = {
  height: 180,
  width: 180,
};

export const contentType = "image/png";

const AppleIcon = () =>
  new ImageResponse(
    <div
      style={{
        alignItems: "center",
        background: "#101010",
        display: "flex",
        height: "100%",
        justifyContent: "center",
        width: "100%",
      }}
    >
      <Logo fill="#ffffff" height="124" width="124" />
    </div>,
    size
  );

export default AppleIcon;
