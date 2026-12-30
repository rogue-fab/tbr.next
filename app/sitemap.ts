import type { MetadataRoute } from "next";
import { getAllTubeBendersWithOverlay, getPublishedDates } from "../lib/catalogOverlay";
import { slugForProduct } from "../lib/ids";
import { JOBS } from "../lib/bestFor";
import { livePairs } from "../lib/headToHead";
import { getModelFacts } from "../lib/modelFacts";

// Rebuild on demand so newly-completed model reviews appear as data is entered.
export const revalidate = 3600;

function siteBase(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://www.tubebenderreviews.com"
  ).replace(/\/+$/, "");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteBase();

  const staticPages: MetadataRoute.Sitemap = [
    { url: base, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/reviews`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${base}/compare`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/best`, changeFrequency: "weekly", priority: 0.7 },
    ...JOBS.map((j) => ({ url: `${base}/best/${j.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    { url: `${base}/guide`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/springback`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${base}/scoring`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/scoring/changelog`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/pricing`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/photos`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/about`, changeFrequency: "yearly", priority: 0.4 },
  ];

  // Only include reviews for ACTIVE (fully-complete) models, so we never point
  // search engines at thin, zero-score placeholder pages while data is entered.
  let reviewPages: MetadataRoute.Sitemap = [];
  let pairPages: MetadataRoute.Sitemap = [];
  try {
    // Real change dates only. A date that is always "now" teaches search engines to ignore it.
    const dates = await getPublishedDates().catch(() => ({} as Record<string, string>));
    const products = await getAllTubeBendersWithOverlay();
    reviewPages = products
      .filter((p) => (p as any).active === true)
      .map((p) => ({
        url: `${base}/reviews/${slugForProduct(p as any)}`,
        ...(dates[(p as any).id] ? { lastModified: dates[(p as any).id] } : {}),
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
    pairPages = livePairs(await getModelFacts()).map((p) => ({ url: `${base}/compare/${p.slug}`, changeFrequency: "weekly" as const, priority: 0.8 }));
  } catch {
    // If the DB is unreachable, still return the static pages.
  }

  return [...staticPages, ...pairPages, ...reviewPages];
}
