import { LINKS } from "@/constants/links";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";

import { getSiteUrl } from "./metadata";

type JsonLd = Record<string, unknown>;

const serializeJsonLd = (value: JsonLd) =>
  JSON.stringify(value).replaceAll("<", "\\u003c");

const JsonLdScript = ({ data, id }: { data: JsonLd; id: string }) => (
  <script
    // eslint-disable-next-line react/no-danger
    dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    id={id}
    type="application/ld+json"
  />
);

export const JsonLdScripts = async () => {
  const siteUrl = await getSiteUrl();
  const homeUrl = new URL(ROUTES.HOME, siteUrl).toString();
  const repositoryUrl = LINKS.GITHUB;

  return (
    <>
      <JsonLdScript
        data={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          description: SITE.DESCRIPTION,
          name: SITE.NAME,
          url: homeUrl,
        }}
        id="website-json-ld"
      />
      <JsonLdScript
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareSourceCode",
          codeRepository: repositoryUrl,
          description: SITE.DESCRIPTION,
          license: LINKS.LICENSE,
          name: SITE.NAME,
          programmingLanguage: "TypeScript",
          runtimePlatform: "Node.js",
          url: homeUrl,
        }}
        id="software-json-ld"
      />
      <JsonLdScript
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: SITE.ORGANIZATION,
          sameAs: [LINKS.TARKA_WORKS, LINKS.X],
          url: LINKS.TARKA_WORKS,
        }}
        id="organization-json-ld"
      />
    </>
  );
};

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export const BreadcrumbJsonLd = async ({
  items,
}: {
  items: BreadcrumbItem[];
}) => {
  const siteUrl = await getSiteUrl();

  return (
    <JsonLdScript
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, index) => ({
          "@type": "ListItem",
          item: new URL(item.path, siteUrl).toString(),
          name: item.name,
          position: index + 1,
        })),
      }}
      id="breadcrumb-json-ld"
    />
  );
};
