import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd from "../../../components/JsonLd";
import MoreComparisons from "../../../components/facts/MoreComparisons";
import OwnerNote from "../../../components/facts/OwnerNote";
import { categoryRows, compareRows, livePairs } from "../../../lib/headToHead";
import { trailJsonLd } from "../../../lib/jsonld";
import { getModelFacts, usd, type ModelFacts } from "../../../lib/modelFacts";
import { pageMeta } from "../../../lib/pageMeta";

export const revalidate = 3600;

type Props = { params: Promise<{ pair: string }> };

const load = async (slug: string) => {
  const pairs = livePairs(await getModelFacts());
  return { pairs, pair: pairs.find((p) => p.slug === slug) };
};

export async function generateStaticParams() {
  return livePairs(await getModelFacts()).map((p) => ({ pair: p.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { pair } = await load((await params).pair);
  if (!pair) return { title: "Comparison not found", robots: { index: false } };
  const { a, b, slug } = pair;
  return pageMeta({
    title: `${a.name} vs ${b.name}`,
    description: `${a.name} (${a.score}/100) against ${b.name} (${b.score}/100): price ready to bend, largest tube, bend angle, dies and warranty, and which one suits which job.`,
    path: `/compare/${slug}`, share: slug, type: "article",
  });
}

const H2 = "text-xl font-semibold text-gray-900 dark:text-gray-100";
const TH = "px-3 py-2 text-left align-bottom font-semibold text-gray-900 dark:text-gray-100";
const WIN = "bg-emerald-50 font-semibold text-gray-900 dark:bg-emerald-950/50 dark:text-gray-100";

function PriceSum({ m }: { m: ModelFacts }) {
  const lines = m.priceParts.filter((l) => l.amount > 0);
  return (
    <div>
      <h3 className="font-semibold text-gray-900 dark:text-gray-100">{m.name}</h3>
      <dl className="mt-1 max-w-sm tabular-nums">
        {lines.map((l) => <div key={l.key} className="flex justify-between gap-4"><dt>{l.label}</dt><dd>{usd(l.amount)}</dd></div>)}
        {m.price != null && <div className="mt-1 flex justify-between gap-4 border-t border-gray-300 pt-1 font-semibold text-gray-900 dark:border-gray-700 dark:text-gray-100"><dt>Total</dt><dd>{usd(m.price)}</dd></div>}
      </dl>
      {m.pending && <p className="mt-2 text-amber-800 dark:text-amber-300">We found a mistake in this price and are correcting it. The score may move a little when it&apos;s fixed.</p>}
      <p className="mt-2"><Link href={`/reviews/${m.slug}#price`} className="underline">Which dies this covers</Link></p>
    </div>
  );
}

export default async function PairPage({ params }: Props) {
  const { pairs, pair } = await load((await params).pair);
  if (!pair) notFound();
  const { a, b } = pair;
  const rows = compareRows(pair), cats = categoryRows(pair);
  const [hi, lo, loSide] = a.score >= b.score ? [a, b, "b" as const] : [b, a, "a" as const];
  const picks = (side: "a" | "b") => rows.filter((r) => r.win === side && r.pick).map((r) => r.pick!);
  const loBest = rows.filter((r) => r.win === loSide && r.pick);
  const unsettled = [a, b].filter((m) => m.pending);
  const cheap = a.price != null && b.price != null && !unsettled.length && a.price !== b.price ? (a.price < b.price ? [a, b] : [b, a]) : null;
  const rogueFab = [a, b].find((m) => m.brand === "RogueFab");
  const related = pairs.filter((p) => p.slug !== pair.slug && [p.a.slug, p.b.slug].some((s) => s === a.slug || s === b.slug));

  return (
    <main className="mx-auto max-w-4xl py-2 text-gray-800 dark:text-gray-200">
      <JsonLd data={trailJsonLd([["Compare", "/compare"], [`${a.name} vs ${b.name}`, `/compare/${pair.slug}`]])} />
      <h1 className="text-3xl font-bold leading-tight text-gray-900 dark:text-gray-100 sm:text-4xl">{a.name} vs {b.name}</h1>
      <OwnerNote makes={rogueFab ? `the ${rogueFab.name.replace(/^RogueFab /, "")}` : null} />

      <p data-answer="" className="mt-5 text-lg leading-relaxed">
        {hi.score === lo.score ? `They tie at ${hi.score} out of 100. ` : `The ${hi.name} scores higher, ${hi.score} to ${lo.score}. `}
        {cheap && `${cheap[0] === hi && hi.score !== lo.score ? "It also" : `The ${cheap[0]!.name}`} costs less to get bending, ${usd(cheap[0]!.price!)} against ${usd(cheap[1]!.price!)}. `}
        {unsettled.length > 0 && `We're correcting the price of the ${unsettled.map((m) => m.name).join(" and the ")}, so don't pick on price yet. `}
        {loBest.length > 0 && `The ${lo.name} still wins on ${loBest.slice(0, 3).map((r) => r.label.replace(/ \(.*| on 1-3.*|, .*/g, "").toLowerCase()).join(loBest.length > 2 ? ", " : " and ").replace(/, ([^,]*)$/, " and $1")}.`}
      </p>

      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        {([[a, "a"], [b, "b"]] as const).map(([m, side]) => (
          <section key={m.slug}>
            <h2 className={H2}>Pick the {m.name} if</h2>
            {picks(side).length ? <ul className="mt-2 list-disc space-y-1 pl-5">{picks(side).map((t) => <li key={t}>{t}</li>)}</ul> : <p className="mt-2">It doesn&apos;t beat the other one on anything we compare here.</p>}
            <p className="mt-3"><Link href={`/reviews/${m.slug}`} className="font-medium underline">Full review and sources</Link></p>
          </section>
        ))}
      </div>

      <h2 className={`mt-10 ${H2}`}>Side by side</h2>
      <p className="mt-1 text-sm">The better figure is shaded. Our sources are in the two reviews.</p>
      <table className="mt-3 w-full table-fixed border-collapse text-sm">
        <thead><tr><th scope="col" className={TH}><span className="sr-only">What we compared</span></th><th scope="col" className={TH}>{a.name}</th><th scope="col" className={TH}>{b.name}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-gray-200 align-top dark:border-gray-700">
              <th scope="row" className="py-2 pr-3 text-left font-medium">{r.label}</th>
              <td className={`px-3 py-2 ${r.win === "a" ? WIN : ""}`}>{r.a}{r.win === "a" && <span className="sr-only"> (better)</span>}</td>
              <td className={`px-3 py-2 ${r.win === "b" ? WIN : ""}`}>{r.b}{r.win === "b" && <span className="sr-only"> (better)</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className={`mt-10 ${H2}`}>What it takes to start bending</h2>
      <div className="mt-3 grid gap-8 text-sm sm:grid-cols-2"><PriceSum m={a} /><PriceSum m={b} /></div>
      <p className="mt-3 text-sm">Regular prices for the least expensive round tube die set. <Link href="/pricing" className="underline">How we handle prices</Link></p>

      <h2 className={`mt-10 ${H2}`}>Where the points went</h2>
      <table className="mt-3 w-full border-collapse text-sm tabular-nums">
        <thead><tr><th scope="col" className={`${TH} pl-0`}>Category</th><th scope="col" className={`${TH} text-right`}>{a.name}</th><th scope="col" className={`${TH} text-right`}>{b.name}</th><th scope="col" className={`${TH} pr-0 text-right`}>Most</th></tr></thead>
        <tbody>
          {cats.map((c) => (
            <tr key={c.key} className="border-t border-gray-200 dark:border-gray-700">
              <th scope="row" className="py-1.5 pr-3 text-left font-medium"><Link href={`/scoring#${c.key}`} className="underline decoration-gray-400 underline-offset-2">{c.name}</Link></th>
              <td className={`px-3 py-1.5 text-right ${c.a > c.b ? WIN : ""}`}>{c.a}</td>
              <td className={`px-3 py-1.5 text-right ${c.b > c.a ? WIN : ""}`}>{c.b}</td>
              <td className="py-1.5 text-right">{c.max}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-gray-400 font-semibold text-gray-900 dark:text-gray-100"><th scope="row" className="py-2 text-left">Total</th><td className="px-3 py-2 text-right">{a.score}</td><td className="px-3 py-2 text-right">{b.score}</td><td className="py-2 text-right">100</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-sm">Scores come from what each maker publishes. We haven&apos;t tested these two against each other, and a blank spec scores 0 even if the machine can do it.</p>

      <div className="mt-12"><MoreComparisons pairs={related} /></div>
    </main>
  );
}
