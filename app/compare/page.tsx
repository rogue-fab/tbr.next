import { MANDREL_KITS } from "../../lib/mandrelKit";
import { Suspense } from "react";
import Link from "next/link";
import CompareTable, { Table, type CompareRow } from "../../components/CompareTable";
import MoreComparisons from "../../components/facts/MoreComparisons";
import { getAllTubeBendersWithOverlay } from "../../lib/catalogOverlay";
import { selectPublicModels } from "../../lib/completeness";
import { livePairs } from "../../lib/headToHead";
import { slugForProduct, titleOf } from "../../lib/ids";
import { getModelFacts } from "../../lib/modelFacts";
import { pageMeta } from "../../lib/pageMeta";
import { getProductScore, TOTAL_POINTS } from "../../lib/scoring";
import { computeSystemPrice } from "../../lib/systemPrice";

// Built once and refreshed hourly, or as soon as something is published.
export const revalidate = 3600;

export const metadata = pageMeta({
  title: "Compare Tube Benders Side by Side",
  description: "Score, complete setup price, power, largest tube, mandrel and S-bends for every tube bender we've reviewed, in one table.",
  path: "/compare",
});

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function formatOd(raw: unknown): string {
  const n = parseFloat(String(raw ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? `${Number(n.toFixed(3))}"` : "—";
}

function mandrelLabel(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "bronze" || s === "available" || s.includes("nickel")) return "Bronze";
  return s === "economy" ? "Economy" : "Unavailable";
}

export default async function ComparePage() {
  // Only complete, verified models. An unfinished one must not show a partial score.
  const products = selectPublicModels((await getAllTubeBendersWithOverlay()) as any[]).visible;
  const rows: CompareRow[] = products
    .map((p) => {
      const scored = getProductScore(p);
      const { min, max } = computeSystemPrice(p);
      // From the score itself, so the table can't disagree with the points.
      const sBend = scored.breakdown?.find((b) => b.key === "sBendCapability")?.points ?? 0;
      return {
        id: p.id, slug: slugForProduct(p), name: titleOf(p), score: scored.total ?? null,
        price: !min ? "—" : max && Math.round(max) !== Math.round(min) ? `${money(min)} – ${money(max)}` : money(min),
        power: p.powerType ?? "—", od: formatOd(p.maxCapacity ?? p.max_od), mandrel: mandrelLabel(p.mandrel) + (MANDREL_KITS[p.id] ? ` (${MANDREL_KITS[p.id]!.short})` : ""),
        sBend: sBend >= 3 ? "True S-bend" : sBend >= 2 ? "Partial" : "Not documented",
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <main className="container mx-auto px-4 py-6">
      <h1 className="mb-4 text-2xl font-semibold">Compare tube benders</h1>
      <Suspense fallback={<Table rows={rows} outOf={TOTAL_POINTS} />}>
        <CompareTable rows={rows} outOf={TOTAL_POINTS} />
      </Suspense>
      <div className="mt-10"><MoreComparisons pairs={livePairs(await getModelFacts())} /></div>
      <div className="mt-6 text-sm text-muted-foreground">
        <Link className="underline" href="/reviews">Browse reviews</Link>
      </div>
    </main>
  );
}
