"use client";

import Image from "next/image";
import { useState } from "react";

import type { InstallAudience } from "./install-switcher";
import { InstallSwitcher } from "./install-switcher";

export const HeroAudience = function HeroAudience({
  tagline,
}: {
  tagline: string;
}) {
  const [audience, setAudience] = useState<InstallAudience>("humans");

  return (
    <>
      <div className="relative z-10 max-w-5xl text-center font-normal! text-heading-40 md:text-heading-48 lg:text-heading-56">
        <div className="pointer-events-none relative z-0 mb-8 aspect-square w-[min(78vw,360px)] md:absolute md:left-1/2 md:top-1/2 md:mb-0 md:h-[6.5em] md:w-auto md:max-w-none md:-translate-x-1/2 md:translate-y-[calc(-50%-0.42em)]">
          <Image
            alt=""
            aria-hidden="true"
            className="object-contain opacity-[0.09] dark:invert"
            fill
            priority
            sizes="(min-width: 601px) 364px, 78vw"
            src="/soubi.svg"
          />
        </div>
        <h1 className="relative w-full max-w-[10em] text-balance">
          The framework for building agent plugins
        </h1>
      </div>
      <p className="relative z-10 w-full pt-[0.35em] text-center text-balance text-copy-16 text-gray-900 md:max-w-2xl md:text-copy-18 lg:text-copy-20">
        {tagline}
      </p>
      <InstallSwitcher
        className="z-10 mt-2 items-center"
        onValueChange={setAudience}
        value={audience}
      />
    </>
  );
};
