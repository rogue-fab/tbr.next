// Test version of the home page with the bar for every machine in the hero. Shared by link only: not in the menu, sitemap or search results.
import { pageMeta } from "../../lib/pageMeta";
import HomeHero3D from "../../components/HomeHero3D";
import HomePage from "../../components/HomePage";

export const revalidate = 3600;

export const metadata = pageMeta({
  title: "Home page test",
  description:
    "A test version of the home page.",
  path: "/alt",
  index: false,
});

export default function AltPage() {
  return <HomePage hero={({ models }) => <HomeHero3D models={models} lineup />} />;
}
