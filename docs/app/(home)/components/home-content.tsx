import type { Metadata } from "next";

import { CallToAction } from "./cta";
import { FeatureGrid } from "./feature-grid";
import { FileTree } from "./file-tree";
import { Footer } from "./footer";
import { HeroAudience } from "./hero-audience";
import { NativeArtifacts } from "./native-artifacts";

const title = "Soubi";
const tagline =
  "Build one portable plugin with a folder. Ship it natively to every coding-agent harness.";

export const homeMetadata: Metadata = {
  description: tagline,
  openGraph: {
    description: tagline,
    images: ["/soubi-og.png"],
    title,
  },
  title: {
    absolute: title,
  },
  twitter: {
    card: "summary_large_image",
    description: tagline,
    images: ["/soubi-og.png"],
    title,
  },
};

export const HomeContent = () => (
  <>
    <div className="bg-background-200 pb-32">
      <div className="mx-auto w-full max-w-[1080px]">
        <section className="relative isolate flex min-h-[80vh] flex-col items-center justify-center gap-y-5 px-4 pt-24 pb-12 text-center sm:px-12 sm:pb-16 sm:pt-42">
          <HeroAudience tagline={tagline} />
        </section>
        <FileTree />
        <NativeArtifacts />
        <FeatureGrid />
        <CallToAction />
      </div>
    </div>
    <Footer />
  </>
);
