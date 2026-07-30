import { DocsLayout } from "fumadocs-ui/layouts/docs";

import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";

const Layout = ({ children }: LayoutProps<"/docs">) => {
  const options = baseOptions();
  const links = options.links?.map((item) => ({
    ...item,
    on: "nav" as const,
  }));

  return (
    <DocsLayout {...options} links={links} tree={source.getPageTree()}>
      {children}
    </DocsLayout>
  );
};

export default Layout;
