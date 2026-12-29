import HomeHero3D from "../components/HomeHero3D";
import HomePage from "../components/HomePage";

export const revalidate = 3600;

export const metadata = {
  title: { absolute: "Tube Bender Reviews: Compare Specs, Real Prices and Scores" },
  description:
    "Compare tube benders on published specs and complete setup prices. Pick your tube size and bend angle and see which machines can do it, with every source linked.",
};

export default function Page() {
  return <HomePage hero={({ models }) => <HomeHero3D models={models} />} />;
}
