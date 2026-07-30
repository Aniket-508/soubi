import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getMDXComponents } from "@/components/mdx";
import { GITHUB, LINKS } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { getPageImage, getPageMarkdownUrl, source } from "@/lib/source";
import { BreadcrumbJsonLd } from "@/seo/json-ld";
import { createPageMetadata } from "@/seo/metadata";

const formatSegment = (segment: string) =>
  segment
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const Page = async (props: PageProps<"/docs/[[...slug]]">) => {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) {
    notFound();
  }

  const Mdx = page.data.body;
  const markdownUrl = getPageMarkdownUrl(page).url;
  const breadcrumbItems = [
    { name: SITE.NAME, path: ROUTES.HOME },
    { name: "Docs", path: ROUTES.DOCS },
    ...page.slugs.map((slug, index) => ({
      name:
        index === page.slugs.length - 1 ? page.data.title : formatSegment(slug),
      path: `${ROUTES.DOCS}/${page.slugs.slice(0, index + 1).join("/")}`,
    })),
  ];

  return (
    <>
      <BreadcrumbJsonLd items={breadcrumbItems} />
      <DocsPage toc={page.data.toc} full={page.data.full}>
        <DocsTitle>{page.data.title}</DocsTitle>
        <DocsDescription className="mb-0">
          {page.data.description}
        </DocsDescription>
        <div className="flex flex-row gap-2 items-center border-b pb-6">
          <MarkdownCopyButton markdownUrl={markdownUrl} />
          <ViewOptionsPopover
            markdownUrl={markdownUrl}
            githubUrl={`${LINKS.GITHUB}/blob/${GITHUB.BRANCH}/${GITHUB.DOCS_PATH}/${page.path}`}
          />
        </div>
        <DocsBody>
          <Mdx
            components={getMDXComponents({
              a: createRelativeLink(source, page),
            })}
          />
        </DocsBody>
      </DocsPage>
    </>
  );
};

export default Page;

export const generateStaticParams = () => source.generateParams();

export const generateMetadata = async (
  props: PageProps<"/docs/[[...slug]]">
): Promise<Metadata> => {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) {
    notFound();
  }

  return createPageMetadata({
    description: page.data.description ?? SITE.DESCRIPTION,
    image: getPageImage(page).url,
    path: page.url,
    title: page.data.title,
  });
};
