import Link from "next/link";

export const CallToAction = function CallToAction() {
  return (
    <section className="px-4 py-10">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 md:flex-row">
        <h2 className="font-medium! text-heading-32 tracking-tighter text-gray-1000 sm:text-heading-40">
          Build your first portable plugin today.
        </h2>
        <Link
          className="inline-flex h-12 w-fit items-center justify-center rounded-full bg-gray-1000 px-6 font-medium text-background-100 text-base transition-colors hover:bg-gray-900"
          href="/docs/getting-started"
        >
          Get started
        </Link>
      </div>
    </section>
  );
};
