import { pageMeta } from "../../lib/pageMeta";
import Link from "next/link";
import ContactForm from "../../components/ContactForm";
import { getAllTubeBendersWithOverlay } from "../../lib/catalogOverlay";
import { selectPublicModels } from "../../lib/completeness";
import { slugForProduct } from "../../lib/ids";
import { pointsLost } from "../../lib/pointsLost";

export const revalidate = 3600;

export const metadata = pageMeta({
  title: "About and Disclosures: Who Owns This Site",
  description:
    "Joseph Gambino runs TubeBenderReviews and owns RogueFab, one of the brands scored here. How that's kept fair, and where RogueFab loses points.",
  path: "/about",
});

export default async function AboutPage() {
  const mine = selectPublicModels(await getAllTubeBendersWithOverlay()).visible
    .filter((p: any) => p.brand === "RogueFab")
    .map((p: any) => ({ slug: slugForProduct(p), model: String(p.model), lost: pointsLost(p) }));
  return (
    <main className="container mx-auto px-4 py-10 max-w-4xl">
      {/* Contact Form - Primary CTA */}
      <ContactForm />

      <div className="mt-12 space-y-8">
        <h1 className="text-3xl font-semibold mb-6">About & Disclosures</h1>

      <section className="mb-8 space-y-3">
        <h2 className="text-xl font-semibold">Who runs TubeBenderReviews</h2>
        <p className="text-sm text-muted-foreground">
          TubeBenderReviews is published by <strong>Joseph Gambino</strong> — a
          mechanical engineer and the founder of Rogue Fabrication (RogueFab).
          Yes, I own RogueFab. And yes, we make tube benders.
        </p>
        <p className="text-sm text-muted-foreground">
          This site exists because most tube bender "reviews" online are either
          thin marketing pieces or random forum opinions. I wanted a
          single place where you can compare all the major manual and hydraulic
          benders using one scoring system, with the rules written down in
          public.
        </p>
      </section>

      <section id="fairness" className="mb-8 scroll-mt-24 space-y-3">
        <h2 className="text-xl font-semibold">Ownership & conflicts of interest</h2>
        <p className="text-sm text-muted-foreground">
          I am the majority owner of Rogue Fabrication, LLC. That means I have a
          direct financial interest in one of the brands listed on this site.
          You should know that up front.
        </p>
        <p className="text-sm text-muted-foreground">
          To keep things honest, every brand (including RogueFab) is scored
          using the{" "}
          <Link href="/scoring" className="underline">
            same published 14-category, 100-point scoring framework
          </Link>
          . RogueFab does not get special categories, hidden weights, or
          "editor-only" bonuses. If a RogueFab product scores well, it&apos;s
          because it wins on the published criteria. If it doesn&apos;t, the
          score reflects that.
        </p>
        <p className="text-sm text-muted-foreground">
          You can check it yourself. Every review shows how each point was earned and links to our sources. When a rule changes, the{" "}
          <Link href="/scoring/changelog" className="underline">
            scoring changelog
          </Link>{" "}
          says why, and what it did to RogueFab&apos;s own scores.
        </p>
      </section>

      {mine.length > 0 && (
        <section id="roguefab-weak-spots" className="mb-8 scroll-mt-24 space-y-3">
          <h2 className="text-xl font-semibold">Where RogueFab loses points</h2>
          <p className="text-sm text-muted-foreground">
            None of my benders is rated for round tube over 2&quot;. If you need to go bigger, buy something else. Our manual isn&apos;t online, and the hydraulic options use imported cylinders. This list comes straight from the live scores:
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {mine.map((m) => (
              <div key={m.slug} className="rounded-lg border border-gray-200 p-4 text-sm dark:border-gray-700">
                <h3 className="font-semibold"><Link href={`/reviews/${m.slug}`} className="underline">{m.model}</Link></h3>
                <ul className="mt-2 space-y-1.5">
                  {m.lost.map((l) => <li key={l.key} className="flex justify-between gap-3"><span>{l.name}</span><span className="whitespace-nowrap font-semibold tabular-nums">{l.points}/{l.max}</span></li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mb-8 space-y-3">
        <h2 className="text-xl font-semibold">How the scoring works</h2>
        <p className="text-sm text-muted-foreground">
          The scoring system is built around real specs and real trade-offs, not
          vague vibes. Each product is evaluated on things like:
        </p>
        <ul className="list-disc pl-6 text-sm text-muted-foreground space-y-1">
          <li>Value for money (complete setup price bands)</li>
          <li>Max tube diameter</li>
          <li>What the maker says about where it and its parts are made</li>
          <li>Maximum bend angle</li>
          <li>Wall thickness capability (for 1.75&quot; DOM)</li>
          <li>Die selection and shapes</li>
          <li>Years in business and track record</li>
          <li>Upgrade path, modular clamping, and mandrel options</li>
          <li>S-bend capability and real-world flexibility</li>
        </ul>
        <p className="text-sm text-muted-foreground">
          You can read the full scoring breakdown on the{" "}
          <Link href="/scoring" className="underline">
            Scoring Methodology
          </Link>{" "}
          page. The short version: there is one scoring model, it&apos;s
          transparent, and it applies to everyone.
        </p>
      </section>

      <section className="mb-8 space-y-3">
        <h2 className="text-xl font-semibold">Data sources & corrections</h2>
        <p className="text-sm text-muted-foreground">
          Specs and pricing start from the manufacturers&apos; published data,
          then get normalized so you can compare apples to apples. On top of
          that, I maintain a private admin panel that lets me correct or update
          specs without redeploying the whole site.
        </p>
        <p className="text-sm text-muted-foreground">
          If you represent a brand and notice an error,{" "}
          <span className="font-medium">email me with documentation</span> and
          I&apos;ll fix it. I care much more about being correct than &quot;winning&quot;
          a comparison.
        </p>
      </section>

      <section className="mb-8 space-y-3">
        <h2 className="text-xl font-semibold">Affiliate links & money</h2>
        <p className="text-sm text-muted-foreground">
          At the time of writing, this site does not take paid placement and
          does not accept &quot;pay to win&quot; deals from any brand. In the future,
          some outbound links may be affiliate links, which means the site could
          earn a small commission if you buy through them. If/when that happens,
          those links will be labeled clearly.
        </p>
      </section>

      <p className="text-xs text-muted-foreground">
        Last updated: December 29, 2026
      </p>
      </div>
    </main>
  );
}
