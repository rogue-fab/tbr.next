// lib/jsonld.ts
//
// Schema.org JSON-LD builders. This is the machine-readable layer that lets
// Google show rich results and lets AI answer engines (ChatGPT, Perplexity,
// Google AI Overviews) cite our scores and sources directly.
//
// Honesty note: we emit a single editorial `Review` by Joseph Gambino, who owns
// RogueFab, with our own 0–100 rating — NOT a faked aggregateRating of
// user reviews we don't have. That keeps it defensible and policy-clean.

import { hasPhoto } from "./productImages";
import { siteBase, absoluteUrl } from "./site";
import { titleOf, slugForProduct } from "./ids";

export function organizationJsonLd() {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "TubeBenderReviews",
    url: base,
    logo: `${base}/icon.svg`,
    description:
      "Tube bender comparisons on a published 100-point scoring system, with every score backed by cited sources. Published by Joseph Gambino, who owns RogueFab, one of the brands compared.",
    founder: { "@type": "Person", name: "Joseph Gambino", jobTitle: "Mechanical engineer", worksFor: { "@type": "Organization", name: "Rogue Fabrication", url: "https://www.roguefab.com" } },
  };
}

export function websiteJsonLd() {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "TubeBenderReviews",
    url: base,
    publisher: { "@type": "Organization", name: "TubeBenderReviews" },
  };
}

/** Editorial review of a product (we are the author; the maker's machine is itemReviewed). */
export function reviewJsonLd(product: any, score: number | null, updated?: string) {
  const base = siteBase();
  const title = titleOf(product);
  const url = `${base}/reviews/${slugForProduct(product)}`;
  // Only a real photo of this machine, never the placeholder.
  const img = hasPhoto(slugForProduct(product)) ? absoluteUrl(product?.image) : undefined;

  const itemReviewed: Record<string, unknown> = {
    "@type": "Product",
    name: title,
    category: "Tube bender",
    ...(product?.brand ? { brand: { "@type": "Brand", name: String(product.brand) } } : {}),
    ...(product?.model ? { model: String(product.model) } : {}),
    ...(img ? { image: img } : {}),
  };

  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Review",
    name: `${title} Review`,
    itemReviewed,
    author: { "@type": "Person", name: "Joseph Gambino", jobTitle: "Mechanical engineer", url: `${base}/about`, worksFor: { "@type": "Organization", name: "Rogue Fabrication", url: "https://www.roguefab.com" } },
    publisher: { "@type": "Organization", name: "TubeBenderReviews" },
    url,
    ...(updated ? { dateModified: updated } : {}),
  };

  if (typeof score === "number" && Number.isFinite(score)) {
    data.reviewRating = {
      "@type": "Rating",
      ratingValue: score,
      bestRating: 100,
      worstRating: 0,
    };
  }

  return data;
}

export function breadcrumbJsonLd(product: any) {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: base },
      { "@type": "ListItem", position: 2, name: "Reviews", item: `${base}/reviews` },
      {
        "@type": "ListItem",
        position: 3,
        name: titleOf(product),
        item: `${base}/reviews/${slugForProduct(product)}`,
      },
    ],
  };
}

/** Breadcrumb trail for pages that aren't reviews. Each step is [name, path]. */
export function trailJsonLd(steps: [string, string][]) {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [["Home", ""] as [string, string], ...steps].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${base}${path}` })),
  };
}

/** FAQ schema — extractable Q&A for AI answer engines + potential rich results. */
export function faqJsonLd(items: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: it.a },
    })),
  };
}

/** Ranked list of reviews (for the /reviews index). */
export function itemListJsonLd(items: Array<{ slug: string; name: string }>) {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${base}/reviews/${it.slug}`,
      name: it.name,
    })),
  };
}
