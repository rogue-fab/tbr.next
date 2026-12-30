import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd from "../../../components/JsonLd";
import MoreComparisons from "../../../components/facts/MoreComparisons";
import OwnerNote from "../../../components/facts/OwnerNote";
import { JOBS } from "../../../lib/bestFor";
import { livePairs } from "../../../lib/headToHead";
import { itemListJsonLd, trailJsonLd } from "../../../lib/jsonld";
import { getModelFacts, usd } from "../../../lib/modelFacts";
import { pageMeta } from "../../../lib/pageMeta";

export const revalidate = 3600;
export const dynamicParams = false;

type Props = { params: Promise<{ slug: string }> };

export const generateStaticParams = () => JOBS.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const job = JOBS.find((j) => j.slug === slug);
  return job ? pageMeta({ title: job.title, description: job.description, path: `/best/${slug}`, share: slug, type: "article" }) : {};
}

const H2 = "text-xl font-semibold text-gray-900 dark:text-gray-100";
const TH = "py-2 pr-3 text-left align-bottom font-semibold text-gray-900 dark:text-gray-100";

export default async function BestPage({ params }: Props) {
  const { slug } = await params;
  const job = JOBS.find((j) => j.slug === slug);
  if (!job) notFound();
  const all = await getModelFacts();
  const list = all.filter(job.fits), unsure = all.filter((m) => !job.fits(m) && job.unsure?.(m)), out = all.filter((m) => !list.includes(m) && !unsure.includes(m));
  const top = list[0];
  const priced = list.filter((m) => m.price != null && !m.pending).sort((a, b) => a.price! - b.price!);
  const cheapest = priced[0];
  const otherTop = top?.brand === "RogueFab" ? list.find((m) => m.brand !== "RogueFab") : undefined;
  const rogueFab = list.some((m) => m.brand === "RogueFab");

  return (
    <main className="mx-auto max-w-4xl py-2 text-gray-800 dark:text-gray-200">
      <JsonLd data={[trailJsonLd([["Best for", "/best"], [job.short, `/best/${job.slug}`]]), itemListJsonLd(list.map((m) => ({ slug: m.slug, name: m.name })))]} />
      <h1 className="text-3xl font-bold leading-tight text-gray-900 dark:text-gray-100 sm:text-4xl">{job.heading}</h1>
      <OwnerNote makes={rogueFab ? undefined : null} />
      <p className="mt-5 max-w-2xl text-lg leading-relaxed">{job.intro}</p>
      {top && (
        <p data-answer="" className="mt-3 max-w-2xl text-lg leading-relaxed">
          {list.length} of the {all.length} benders we&apos;ve scored qualify. The {top.name} scores highest, at {top.score} out of 100.
          {otherTop && ` The best one that isn't a RogueFab is the ${otherTop.name}, at ${otherTop.score}.`}
          {cheapest && cheapest !== top && ` The ${cheapest.name} costs the least to get bending, at ${usd(cheapest.price!)}.`}
          {cheapest && cheapest === top && " It also costs the least to get bending."}
          {list.some((m) => m.pending) && " Prices we're still correcting aren't counted in that."}
        </p>
      )}
      {!rogueFab && job.noRogueFab && <p className="mt-3 max-w-2xl">{job.noRogueFab}</p>}

      <table className="mt-6 w-full border-collapse text-sm">
        <thead><tr><th scope="col" className={TH}>Bender</th><th scope="col" className={TH}>Score</th><th scope="col" className={TH}>Starting price</th><th scope="col" className={`${TH} pr-0`}>{job.column}</th></tr></thead>
        <tbody>
          {list.map((m) => (
            <tr key={m.slug} className="border-t border-gray-200 align-top dark:border-gray-700">
              <th scope="row" className="py-2.5 pr-3 text-left"><Link href={`/reviews/${m.slug}`} className="font-semibold text-gray-900 underline underline-offset-2 dark:text-gray-100">{m.name}</Link></th>
              <td className="py-2.5 pr-3 font-semibold tabular-nums text-gray-900 dark:text-gray-100">{m.score}</td>
              <td className="py-2.5 pr-3 tabular-nums">{m.price == null ? "Not published" : usd(m.price)}{m.pending && <span className="block text-amber-800 dark:text-amber-300">being corrected</span>}</td>
              <td className="py-2.5">{job.figure(m)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm">Starting price is a complete setup: bender, die set, power, and a stand if it needs one. <Link href="/pricing" className="underline">How we handle prices</Link></p>

      <h2 className={`mt-10 ${H2}`}>How a bender gets on this list</h2>
      <p className="mt-2 max-w-2xl">{job.rule} Then we rank them by the same <Link href="/scoring" className="underline">100-point score</Link> we use everywhere. That score covers more than this one job, so read the reviews before you decide.</p>
      <ul className="mt-3 max-w-2xl list-disc space-y-1 pl-5">{job.notes.map((n) => <li key={n}>{n}</li>)}</ul>

      {unsure.length > 0 && (
        <>
          <h2 className={`mt-10 ${H2}`}>Might belong here</h2>
          <p className="mt-2 max-w-2xl">We found a mistake in the price of {unsure.length === 1 ? "this one" : "these"} and are correcting it, so we can&apos;t say yet.</p>
          <ul className="mt-2 list-disc pl-5">{unsure.map((m) => <li key={m.slug}><Link href={`/reviews/${m.slug}`} className="underline">{m.name}</Link></li>)}</ul>
        </>
      )}
      {out.length > 0 && (
        <>
          <h2 className={`mt-10 ${H2}`}>Not on the list, and why</h2>
          <ul className="mt-2 space-y-1">{out.map((m) => <li key={m.slug}><Link href={`/reviews/${m.slug}`} className="underline">{m.name}</Link>: {job.why(m)}</li>)}</ul>
        </>
      )}
      <div className="mt-12"><MoreComparisons pairs={livePairs(all)} skip={job.slug} /></div>
    </main>
  );
}
