import ClassicHero from "../components/ClassicHero";
import HomePage from "../components/HomePage";

export const revalidate = 3600;

export const metadata = {
  title: "TBR | TubeBenderReviews",
  description:
    "Compare popular tube benders side-by-side and find the best choice for your shop.",
};

export default function Page() {
  return <HomePage hero={({ modelCount }) => <ClassicHero modelCount={modelCount} />} />;
}
