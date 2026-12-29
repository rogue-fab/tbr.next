// Test version of the home page with the interactive hero. Shared by link only: not in the menu, sitemap or search results.
import HomeHero from "../../components/HomeHero";
import HomePage from "../../components/HomePage";

export const revalidate = 3600;

export const metadata = {
  title: "Home page test | TubeBenderReviews",
  robots: { index: false, follow: true },
};

export default function AltPage() {
  return (
    <div className="[--cta-hover:var(--hb-bar)] [--cta-link:var(--hb-cta-link)] [--cta:var(--hb-cta)] dark:[--cta-hover:#0f5f78]">
      <HomePage hero={({ models }) => <HomeHero models={models} />} />
    </div>
  );
}
