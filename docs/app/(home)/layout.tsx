import { HomeLayout } from "fumadocs-ui/layouts/home";

import { baseOptions } from "@/lib/layout.shared";

const Layout = ({ children }: LayoutProps<"/">) => {
  const options = baseOptions();

  return (
    <HomeLayout
      {...options}
      className="soubi-home-shell"
      nav={{ ...options.nav, transparentMode: "top" }}
    >
      {children}
    </HomeLayout>
  );
};

export default Layout;
