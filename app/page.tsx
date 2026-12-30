import HomeHero3D from "../components/HomeHero3D";
import HomePage from "../components/HomePage";
import { pageMeta } from "../lib/pageMeta";

const TITLE = "Tube Bender Reviews: Compare Specs, Real Prices and Scores";

export const revalidate = 3600;

export const metadata = {
  ...pageMeta({
    title: TITLE,
    description:
      "Compare tube benders on published specs and complete setup prices. Pick your tube size and bend angle and see which machines can do it, with every source linked.",
    path: "/",
  }),
  title: { absolute: TITLE },
};

export default function Page() {
  return <HomePage hero={({ models }) => <HomeHero3D models={models} />} />;
}
