import { displayImage, hasPhoto } from "../../../lib/productImages";
import React from "react";
import Link from "next/link";
import { getAllTubeBendersWithOverlay, getPublishedDates, findTubeBenderWithOverlay } from "../../../lib/catalogOverlay";
import { generateAutoProsCons } from "../../../lib/proCons";
import { slugOf, titleOf, slugForProduct } from "../../../lib/ids";
import { getProductScore, TOTAL_POINTS } from "../../../lib/scoring";
import { pointsLost } from "../../../lib/pointsLost";
import ScoringAndSources from "../../../components/ScoringAndSources";
import JsonLd from "../../../components/JsonLd";
import PriceHistory from "../../../components/PriceHistory";
import PriceMathCard from "../../../components/PriceMathCard";
import { getCheckedDiePrices, getFieldsBeingCorrected, getPublicPriceHistory } from "../../../lib/priceAuditRepo";
import { reviewJsonLd, breadcrumbJsonLd } from "../../../lib/jsonld";
import { siteBase } from "../../../lib/site";
import { classifyOrigin, formatOriginLabel } from "../../../lib/originDisplay";
import { computeSystemPrice } from "../../../lib/systemPrice";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { selectPublicModels } from "../../../lib/completeness";

/** Only published (complete + verified) models get a public review page. */
async function isPublicModel(id: string): Promise<boolean> {
  const all = (await getAllTubeBendersWithOverlay()) as any[];
  return selectPublicModels(all).visible.some((p: any) => p.id === id);
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

const fallbackImg = "/images/products/placeholder.png";

/**
 * Derive a filesystem-safe image path from a product slug or id.
 *
 * Rules:
 * - Lowercase
 * - Only allow [a–z0–9-]
 * - Replace all other characters with "-"
 * - Collapse repeated "-" and trim from ends
 * - Final path: /images/products/{safe-slug}.jpg
 *
 * If everything sanitizes to an empty string, fall back to a shared placeholder.
 */
function imagePathForSlug(slugOrId: string | null | undefined): string {
  const raw = (slugOrId ?? "").toLowerCase().trim();
  if (!raw) return fallbackImg;

  const safe = raw
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  if (!safe) return fallbackImg;

  return `/images/products/${safe}.jpg`;
}

type Product = {
  id: string;
  slug?: string;
  name?: string;
  brand?: string;
  model?: string;
  image?: string;
  highlights?: string[];
  // Safe optional fields that may exist in the catalog:
  type?: string;
  country?: string;
  usaClaim?: string;
  maxCapacity?: string | number;
  capacity?: string | number;
  max_od?: string | number;
  maxWall?: string | number;
  weight?: string | number;
  dimensions?: string;
  warranty?: string;
  // Legacy flat price (entry setup); we prefer component pricing for UI.
  price?: string | number;
  // Pricing breakdown from admin overlay:
  framePriceMin?: string | number;
  framePriceMax?: string | number;
  diePriceMin?: string | number;
  diePriceMax?: string | number;
  hydraulicPriceMin?: string | number;
  hydraulicPriceMax?: string | number;
  standPriceMin?: string | number;
  standPriceMax?: string | number;
};

/** Build a lookup by multiple keys (id, slug, name, brand+model). */
function buildLookup(products: Product[]): Map<string, Product> {
  const map = new Map<string, Product>();
  for (const p of products) {
    const candidates = new Set<string>();
    if (p.id) candidates.add(p.id);
    if (p.slug) candidates.add(p.slug);
    if (p.name) candidates.add(p.name);
    const bm = [p.brand, p.model].filter(Boolean).join(" ");
    if (bm) candidates.add(bm);
    for (const c of candidates) map.set(slugOf(c), p);
  }
  return map;
}

// Expose core specs but omit raw "price" – pricing snapshot below shows min/max system totals.
const SAFE_FIELDS: Array<keyof Product> = [
  "brand",
  "model",
  "type",
  "usaClaim",
  "capacity",
  "max_od",
  "maxWall",
  "weight",
  "dimensions",
  "warranty",
];

/** Human label for a spec key. */
function labelFor(k: keyof Product): string {
  const map: Record<string,string> = {
    brand: "Brand",
    model: "Model",
    type: "Type",
    // Explicitly disclosed as claimed by the manufacturer, not independently audited.
    country: "Country of manufacture (claimed)",
    usaClaim: "USA origin claim",
    capacity: "Capacity",
    max_od: "Max OD",
    maxWall: "Max Wall",
    weight: "Weight",
    dimensions: "Dimensions",
    warranty: "Warranty",
  };
  return map[k] ?? String(k);
}

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = (await findTubeBenderWithOverlay(
    (b) =>
      slugOf(b.id) === slugOf(slug) ||
      slugOf((b as any).slug ?? "") === slugOf(slug) ||
      slugForProduct(b as any) === slug,
  )) as Product | undefined;

  if (!product || !(await isPublicModel((product as any).id))) {
    return { title: "Review not found | TubeBenderReviews", robots: { index: false } };
  }

  const title = titleOf(product as any);
  const { total } = getProductScore(product as any);
  const base = siteBase();
  const url = `${base}/reviews/${slugForProduct(product as any)}`;
  const scored = typeof total === "number" ? ` — ${total}/100` : "";
  const scoredPhrase = typeof total === "number" ? `Scored ${total}/100. ` : "";
  const description = `${scoredPhrase}${title} review: full spec breakdown, transparent 100-point scoring, and cited sources — capacity, tooling cost, mandrel, S-bend, and value for money.`;
  const rawImg = imagePathForSlug((product as any).slug ?? (product as any).id);
  const image = /^https?:\/\//i.test(rawImg) ? rawImg : `${base}${rawImg}`;

  return {
    title: `${title} Review${scored}`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: `${title} Review${scored}`,
      description,
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} Review${scored}`,
      description,
      images: [image],
    },
  };
}

export default async function ReviewPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = await searchParams;
  // Read from the merged catalog so admin overlay edits are reflected.
  const all = await getAllTubeBendersWithOverlay() as Product[];
  const lookup = buildLookup(all);
  const product =
    lookup.get(slugOf(slug)) ??
    (await findTubeBenderWithOverlay((b) => slugOf(b.id) === slugOf(slug) || slugOf(b.slug ?? "") === slugOf(slug)) as Product | undefined);

  // Unknown slug, or a model that isn't published yet (incomplete/unverified data
  // would show an unfair partial score): real 404, not a soft "not found" page.
  if (!product || !selectPublicModels(all).visible.some((p) => p.id === product.id)) {
    notFound();
  }

  const title = titleOf(product);
  const compareHref = `/compare?ids=${encodeURIComponent(product.id)}`;
  const img = displayImage(imagePathForSlug(product.slug ?? product.id), 1200);
 

  // Per-product score (total + breakdown) used both for the main score badge
  // and for the full "score math & citation log" breakdown below.
  const score = getProductScore(product);
  const lost = pointsLost(product).slice(0, 2);

  // Allow the score breakdown panel to auto-open when navigated via
  // .../reviews/[slug]?score=details (used by the "pt details" links).
  const scoreParam = query.score;
  const debugScore = query.debug === "1";
  const scoreDetailsOpen =
    typeof scoreParam === "string"
      ? scoreParam === "details"
      : Array.isArray(scoreParam)
      ? scoreParam.includes("details")
      : false;
  
  // Parse review content fields
  const splitLines = (raw?: string | null): string[] =>
    String(raw ?? "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

  const prosArray = splitLines((product as any).pros);
  const consArray = splitLines((product as any).cons);
  const consSourcesArray = splitLines((product as any).consSources);
  const keyFeaturesArray = splitLines((product as any).keyFeatures);

  // Auto Pros/Cons (facts + dataset rank). Merge enabled auto items with manual items.
  const auto = generateAutoProsCons(product as any, all as any[]);
  const enabledAutoPros = auto.filter((item) => item.type === "pro" && item.enabled).map((item) => item.text);
  const enabledAutoCons = auto.filter((item) => item.type === "con" && item.enabled).map((item) => item.text);

  // We still compute these for the UI decisions below, but the card itself always renders for uniformity.
  const hasAutoProsOrCons = enabledAutoPros.length > 0 || enabledAutoCons.length > 0;

  // Merge: manual items take precedence, then enabled auto items
  const finalPros = prosArray.length > 0 ? prosArray : enabledAutoPros;
  const finalCons = consArray.length > 0 ? consArray : enabledAutoCons;

  const hasProsOrCons = finalPros.length > 0 || finalCons.length > 0;

  const MATERIAL_KEYS = [
    "Mild steel",
    "Stainless steel",
    "4130 chromoly",
    "Aluminum",
    "Titanium",
    "Copper",
    "Brass",
  ];

  const materialsLabels = String((product as any).materials ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => MATERIAL_KEYS.includes(s));

  const highlightsRaw = Array.isArray(product.highlights)
    ? product.highlights
    : String(product.highlights ?? "")
        .split(/[•\n]/)
        .map((s) => s.trim())
        .filter(Boolean);

  // Two models still have a leftover "test data" entry saved in admin.
  const highlightsArray = highlightsRaw.filter((h) => !/^test data$/i.test(String(h).trim()));

  // --- Pricing: same system totals the score uses (incl. the $200 imputed
  // stand and unicode-dash-safe parsing) — see lib/systemPrice.ts ------------
  const { min: minSystemTotal, max: maxSystemTotal } = computeSystemPrice(product);

  const hasPricingSnapshot =
    minSystemTotal !== null || maxSystemTotal !== null;
  // ---------------------------------------------------------------------------

  // Which die sets the prices stand for. The page still works if this can't be read.
  const checkedDies = await getCheckedDiePrices().catch(() => ({}));

  const pendingFields = await getFieldsBeingCorrected(product).catch(() => []);
  const history = await getPublicPriceHistory(product, pendingFields).catch(() => ({ changes: [], held: [] }));
  const updated = (await getPublishedDates().catch(() => ({} as Record<string, string>)))[product.id];

  // Factual "quick take" for the top of the review — extractable by AI engines.
  const priceStr =
    minSystemTotal != null && minSystemTotal > 0
      ? maxSystemTotal != null && maxSystemTotal !== minSystemTotal
        ? `$${minSystemTotal.toFixed(0)}–$${maxSystemTotal.toFixed(0)}`
        : `$${minSystemTotal.toFixed(0)}+`
      : null;
  const scoredCats = (score?.breakdown ?? []).filter(
    (b: any) => b?.maxPoints > 0 && b?.key && b.key !== "debugInput",
  );
  const topCat = scoredCats
    .slice()
    .sort(
      (a: any, b: any) =>
        b.points / b.maxPoints - a.points / a.maxPoints ||
        b.maxPoints - a.maxPoints,
    )[0];

  const specs = SAFE_FIELDS
    .map((k) => {
      let value = product[k];

      // Special handling for Capacity:
      // - If admin has provided a maxCapacity value via the overlay,
      //   treat that as the authoritative "Capacity" shown in the specs
      //   card (this mirrors how the admin grid is currently being used).
      if (k === "capacity") {
        const maxCap = product.maxCapacity;
        if (maxCap !== undefined && maxCap !== null && String(maxCap).trim().length > 0) {
          value = maxCap;
        }
      }

      return [k, value] as const;
    })
    .filter(([, v]) => {
      if (v === undefined || v === null) return false;
      return String(v).trim().length > 0;
    });

  return (
    <main className="container mx-auto px-4 py-6">
      <JsonLd data={[reviewJsonLd(product, score?.total ?? null, updated), breadcrumbJsonLd(product)]} />
      <nav aria-label="Breadcrumb" className="mb-3 text-xs text-gray-500 dark:text-gray-400">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link href="/" className="hover:underline">Home</Link></li>
          <li aria-hidden="true">›</li>
          <li><Link href="/reviews" className="hover:underline">Reviews</Link></li>
          <li aria-hidden="true">›</li>
          <li className="font-medium text-gray-700 dark:text-gray-300" aria-current="page">
            {title}
          </li>
        </ol>
      </nav>
      <h1 className="text-2xl font-semibold mb-3">{title}</h1>
      {score?.total != null && (
        <p className="mb-4 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
          <span className="font-semibold text-gray-900 dark:text-gray-100">Quick take:</span>{" "}
          The {title} scores{" "}
          <span className="font-semibold">{score.total}/100</span> on our published,
          source-cited 100-point system
          {priceStr ? `, at a complete-system price of ${priceStr}` : ""}
          {topCat ? `. Strongest category: ${topCat.criteria} (${topCat.points}/${topCat.maxPoints})` : ""}
          {lost.length > 0 ? `. Loses the most on: ${lost.map((l) => `${l.name} (${l.points}/${l.max})`).join(" and ")}` : ""}.
          {priceStr && (
            <>
              {" "}<a href="#price" className="underline">See how the price adds up</a>
            </>
          )}
        </p>
      )}
      <p data-owner="" className="mb-4 text-sm text-gray-700 dark:text-gray-300">
        <strong className="text-gray-900 dark:text-gray-100">Who&apos;s scoring this:</strong> Joseph Gambino publishes this site and owns RogueFab, which {product.brand === "RogueFab" ? "makes this bender" : "competes with this bender"}. <Link href="/about#fairness" className="underline">How we keep that fair</Link>
      </p>
      {/* Hero image - keep as-is */}
      <div className="rounded-lg overflow-hidden border mb-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt={hasPhoto(slugForProduct(product as any)) ? title : ""} className={`h-64 w-full sm:h-80 ${hasPhoto(slugForProduct(product as any)) ? "bg-white object-contain" : "object-cover"}`} />
      </div>
      {!hasPhoto(slugForProduct(product as any)) && (
        <p className="-mt-2 mb-4 text-sm text-gray-700 dark:text-gray-300">Got one in your shop? <Link href="/photos" className="font-semibold underline">Send us a photo</Link>.</p>
      )}

      <PriceMathCard product={product} checked={checkedDies} pending={pendingFields} />

      <PriceHistory changes={history.changes} held={history.held} />

      {/* Main content grid - responsive with mobile ordering */}
      <section className="mt-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)]">
          {/* LEFT: narrative content */}
          <div className="space-y-6 order-2 lg:order-1">
            {/* Existing highlights block */}
            {highlightsArray?.length ? (
              <section className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Highlights</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700 dark:text-gray-300">
                  {highlightsArray.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* Pros / Cons card */}
            <section className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <h3 className="flex items-center gap-1 text-sm font-semibold text-emerald-700">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 text-xs">
                        ✔
                      </span>
                      Pros
                    </h3>
                    {finalPros.length > 0 ? (
                      <ul className="mt-2 space-y-1 text-sm text-gray-800 dark:text-gray-200">
                        {finalPros.map((line, idx) => (
                          <li key={idx} className="flex gap-2">
                            <span className="mt-[3px] text-emerald-500">•</span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        No pros listed. We explicitly only display pros when they are obvious from direct comparison within the range of models on this site and come from a clear, documented source (manufacturer documentation unless expressly stated otherwise inline with the pro).
                      </p>
                    )}
                  </div>
                  <div>
                    <h3 className="flex items-center gap-1 text-sm font-semibold text-rose-700">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-xs">
                        !
                      </span>
                      Cons
                    </h3>
                    {finalCons.length > 0 ? (
                      <ul className="mt-2 space-y-2 text-sm text-gray-800 dark:text-gray-200">
                        {finalCons.map((line, idx) => {
                          // Sources only apply to admin-entered cons (not auto-generated).
                          const isAutoCon = consArray.length === 0 && idx < enabledAutoCons.length;
                          const source = isAutoCon ? "" : (consSourcesArray[idx] ?? "");
                          return (
                            <li key={idx}>
                              <div className="flex gap-2">
                                <span className="mt-[3px] text-rose-500">•</span>
                                <span>{line}</span>
                              </div>
                              {source && (
                                <div className="mt-0.5 pl-4 text-[0.7rem] text-gray-500 dark:text-gray-400">
                                  Source: {source}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        No cons listed. We explicitly only display cons when they are obvious from direct comparison within the range of models on this site and come from a clear, documented source (manufacturer documentation unless expressly stated otherwise inline with the con).
                      </p>
                    )}
                  </div>
                </div>
              </section>

            {/* Key features */}
            {keyFeaturesArray.length ? (
              <section className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Key features
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {keyFeaturesArray.map((feat, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center rounded-full border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-2.5 py-0.5 text-xs text-gray-800 dark:text-gray-200"
                    >
                      {feat}
                    </span>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Materials compatibility */}
            {materialsLabels.length ? (
              <section className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Materials compatibility
                </h3>
                <p className="mt-1 text-[0.7rem] text-gray-500 dark:text-gray-400">
                  Based on manufacturer documentation; not a substitute
                  for checking your exact material spec.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {materialsLabels.map((label) => (
                    <span
                      key={label}
                      className="inline-flex items-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-0.5 text-xs text-gray-800 dark:text-gray-200"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          {/* RIGHT: specs + score (shown first on mobile) */}
          <aside className="space-y-4 order-1 lg:order-2">
            <div className="rounded-lg border p-4">
              <h2 className="text-base font-medium mb-2">Specs &amp; score</h2>

              {score !== null && (
                <div className="mb-3 rounded-md border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-emerald-900">
                      Overall score
                    </span>
                    <span className="font-semibold text-emerald-900">
                      {score?.total ?? "—"} / {TOTAL_POINTS}
                    </span>
                  </div>
                </div>
              )}

              {hasPricingSnapshot && (
                <div className="mb-3 rounded-md border border-amber-100 bg-amber-50 px-3 py-2 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-amber-900">
                      Pricing snapshot
                    </span>
                    <span className="text-right text-amber-900">
                      {minSystemTotal && (
                        <span className="block">
                          Min system:{" "}
                          <span className="font-semibold">
                            ${minSystemTotal.toFixed(0)}
                          </span>
                        </span>
                      )}
                      {maxSystemTotal && (
                        <span className="block">
                          Max system:{" "}
                          <span className="font-semibold">
                            ${maxSystemTotal.toFixed(0)}
                          </span>
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-[0.7rem] text-amber-900/80">
                    <a href="#price" className="underline">See how this adds up</a>
                  </p>
                </div>
              )}

              {Array.isArray(score?.breakdown) && score.breakdown.length > 0 && (
                <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
                  See the full breakdown below — every category, exactly how it&apos;s
                  scored, how this machine did, and the sources behind the data.
                </p>
              )}

              {specs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No specs available yet.</p>
              ) : (
                <dl className="text-sm">
                  {specs.map(([k, v]) => {
                    let valueStr = String(v);

                    // Origin: drive off the claim TIER (defensible), never assert
                    // "Imported" — we can't verify manufacture, only what's published.
                    // For a USA claim, show the maker's own words + link, not ours.
                    let originNote = "";
                    let originQuote = "";
                    let originSource = "";
                    let reasonText = "";
                    let reasonSource = "";
                    if (k === "usaClaim") {
                      const o = classifyOrigin(valueStr);
                      valueStr = formatOriginLabel(valueStr);
                      originNote = o.usa
                        ? "The manufacturer's own wording, quoted with a link. We don't independently verify where machines are made; any component origins the maker publishes are listed under Origin Disclosure below."
                        : "The manufacturer doesn't publish where this machine is made, so we make no origin claim.";
                      if (o.usa) {
                        // Only echo notes that actually quote the maker; short
                        // working notes ("Page text") just get the link.
                        const notes = String((product as any)?.usaClaimNotes ?? "").trim();
                        originSource = String((product as any)?.usaClaimSource1 ?? "").trim();
                        originQuote = /["“”]/.test(notes)
                          ? notes
                          : /^https?:\/\//i.test(originSource)
                          ? "See the maker's own wording:"
                          : "";
                      }
                      // Any tier call that could be questioned (e.g. a "Made in
                      // USA" claim scored 1 because the maker's own page lists
                      // an imported part) carries a public reason + exact page.
                      if (String((product as any)?.usaClaimReason ?? "").trim()) {
                        reasonText = String((product as any)?.usaClaimReasonNotes ?? "").trim();
                        reasonSource = String((product as any)?.usaClaimReasonSource1 ?? "").trim();
                      }
                    }

                    return (
                      <div
                        key={String(k)}
                        className="flex flex-col gap-0.5 py-1 border-b last:border-b-0"
                      >
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">
                            {labelFor(k)}
                          </dt>
                          <dd className="font-medium text-right">
                            {valueStr}
                          </dd>
                        </div>

                        {originQuote && (
                          <p className="text-[0.7rem] text-gray-700 dark:text-gray-300">
                            {originQuote}
                            {/^https?:\/\//i.test(originSource) && (
                              <>
                                {" "}
                                <a
                                  href={originSource}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow"
                                  className="underline"
                                >
                                  Source
                                </a>
                              </>
                            )}
                          </p>
                        )}

                        {reasonText && (
                          <p className="text-[0.7rem] text-gray-700 dark:text-gray-300">
                            <span className="font-semibold">Why this rating: </span>
                            {reasonText}
                            {/^https?:\/\//i.test(reasonSource) && (
                              <>
                                {" "}
                                <a
                                  href={reasonSource}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow"
                                  className="underline"
                                >
                                  Source
                                </a>
                              </>
                            )}
                          </p>
                        )}

                        {originNote && (
                          <p className="text-[0.7rem] text-muted-foreground">
                            {originNote}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </dl>
              )}
            </div>

            {/* "How scores are calculated" link replacing "Compare models" */}
            <div className="text-xs text-gray-600 dark:text-gray-400">
              <Link
                href="/scoring"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
              >
                <span>How scores are calculated</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </aside>
        </div>
      </section>
      {/*
        The single consolidated per-model scoring view: for every category,
        the score + how it's scored + how this machine did + the sources — all
        in one place. Replaces the old duplicate breakdowns and separate
        citation panel.
      */}
      <div className="mx-auto mt-6 max-w-6xl pb-10 sm:px-6">
        {product && <ScoringAndSources score={score} product={product as any} />}
      </div>

      {debugScore && score?.breakdown?.length ? (
        <section className="mt-8">
          <details className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <summary className="cursor-pointer select-none text-sm font-semibold text-gray-900 dark:text-gray-100">
              Debug scoring (no devtools)
            </summary>
            <div className="mt-3 space-y-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Add <code className="rounded bg-gray-100 dark:bg-gray-800 px-1 py-0.5">?debug=1</code> to toggle this panel.
              </div>
              <pre className="max-h-[520px] overflow-auto rounded bg-gray-50 dark:bg-gray-900 p-3 text-[12px] leading-snug text-gray-900 dark:text-gray-100">
{JSON.stringify(
  {
    total: score.total,
    source: score.source,
    breakdown: score.breakdown,
  },
  null,
  2,
)}
              </pre>
            </div>
          </details>
        </section>
      ) : null}

      <div className="mx-auto max-w-6xl px-6 mt-6 text-sm text-muted-foreground">
        <Link className="underline" href="/reviews">Back to all reviews</Link>
      </div>
    </main>
  );
}