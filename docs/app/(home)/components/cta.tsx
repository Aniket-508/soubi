import Link from "next/link";

import { Button } from "@/components/ui/button";

export const CallToAction = function CallToAction() {
  return (
    <section className="px-4 py-10">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 md:flex-row">
        <h2 className="font-medium! text-heading-32 tracking-tighter text-gray-1000 sm:text-heading-40">
          Build your first portable plugin today.
        </h2>
        <Button asChild className="h-12 w-fit rounded-full text-base" size="lg">
          <Link href="/docs/getting-started">Get started</Link>
        </Button>
      </div>
    </section>
  );
};
