import { SITE } from "@/constants/site";

import { CallToAction } from "./cta";
import { FeatureGrid } from "./feature-grid";
import { FileTree } from "./file-tree";
import { Footer } from "./footer";
import { HeroAudience } from "./hero-audience";
import { NativeArtifacts } from "./native-artifacts";

export const HomeContent = () => (
  <>
    <div className="bg-background-200 pb-32">
      <div className="mx-auto w-full max-w-[1080px]">
        <section className="relative isolate flex min-h-[80vh] flex-col items-center justify-center gap-y-5 px-4 pt-24 pb-12 text-center sm:px-12 sm:pb-16 sm:pt-42">
          <HeroAudience tagline={SITE.DESCRIPTION} />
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
