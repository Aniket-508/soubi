import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { createPageMetadata } from "@/seo/metadata";

import { HomeContent } from "./components/home-content";

export const generateMetadata = () =>
  createPageMetadata({
    absoluteTitle: true,
    description: SITE.DESCRIPTION,
    path: ROUTES.HOME,
    title: SITE.NAME,
  });

const HomePage = () => <HomeContent />;

export default HomePage;
