import { Logo } from "@/components/logo";
import { SITE } from "@/constants/site";

export const OG_IMAGE_SIZE = {
  height: 630,
  width: 1200,
} as const;

const getTitleSize = (title: string) => {
  if (title.length <= 18) {
    return 76;
  }
  if (title.length <= 30) {
    return 66;
  }
  if (title.length <= 44) {
    return 56;
  }
  return 48;
};

interface OgImageProps {
  description: string;
  title: string;
}

export const OgImage = ({ title, description }: OgImageProps) => (
  <div
    style={{
      backgroundColor: "#101010",
      color: "#f7f5f2",
      display: "flex",
      fontFamily: "Arial, sans-serif",
      height: "100%",
      overflow: "hidden",
      position: "relative",
      width: "100%",
    }}
  >
    <Logo
      fill="#ffffff"
      height="680"
      style={{
        bottom: -150,
        position: "absolute",
        right: -150,
        transform: "rotate(-45deg)",
      }}
      width="680"
    />

    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        justifyContent: "space-between",
        padding: "78px 88px 62px",
        position: "relative",
        width: 710,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          maxWidth: 620,
        }}
      >
        <div
          style={{
            fontSize: getTitleSize(title),
            fontWeight: 700,
            letterSpacing: "-0.055em",
            lineHeight: 0.98,
            maxWidth: 620,
          }}
        >
          {title}
        </div>
        <div
          style={{
            color: "#969492",
            fontSize: 28,
            fontWeight: 500,
            letterSpacing: "-0.025em",
            lineHeight: 1.24,
            marginTop: 28,
            maxWidth: 610,
          }}
        >
          {description}
        </div>
      </div>

      <div
        style={{
          color: "#656361",
          display: "flex",
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: "0.01em",
        }}
      >
        Made by {SITE.ORGANIZATION}
      </div>
    </div>
  </div>
);
