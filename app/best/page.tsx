import MoreComparisons from "../../components/facts/MoreComparisons";
import OwnerNote from "../../components/facts/OwnerNote";
import { livePairs } from "../../lib/headToHead";
import { getModelFacts } from "../../lib/modelFacts";
import { pageMeta } from "../../lib/pageMeta";

export const revalidate = 3600;

export const metadata = pageMeta({
  title: "Best Tube Benders by Job",
  description: "The best tube benders for roll cages, tight budgets, 2-1/2\" tube and bending by hand, plus head-to-head comparisons.",
  path: "/best",
});

export default async function BestIndex() {
  return (
    <main className="mx-auto max-w-4xl py-2 text-gray-800 dark:text-gray-200">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 sm:text-4xl">Which tube bender fits the job?</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed">Each list has one test, written at the bottom of its page. A bender either passes it on published specs or it doesn&apos;t.</p>
      <OwnerNote />
      <div className="mt-8"><MoreComparisons pairs={livePairs(await getModelFacts())} /></div>
    </main>
  );
}
