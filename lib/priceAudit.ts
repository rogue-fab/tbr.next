// lib/priceAudit.ts
//
// Price audit: for every published price, what the maker's page showed when a person recorded it,
// what it shows now, and how far that comparison can be trusted. Pure logic only (no database),
// so the admin tab, the API and the weekly checker all judge a price the same way.

import type { PricePart } from "./priceReaders";

export const PRICE_KEYS = [
  "framePriceMin", "framePriceMax", "diePriceMin", "diePriceMax",
  "hydraulicPriceMin", "hydraulicPriceMax", "standPriceMin", "standPriceMax",
] as const;
export type PriceKey = (typeof PRICE_KEYS)[number];

/** A price read from one dated copy of a page. value null = page loaded, price not on it. */
export type PriceObservation = { date: string; value: number | null; /** Public copy (Internet Archive). Missing for pages we saved ourselves. */ url?: string };

export type PriceAuditItem = {
  productId: string;
  /** Fields that share this price and source, e.g. frame min and max when a maker sells one frame. */
  fields: PriceKey[];
  label: string;
  published: number;
  publishedDate: string;
  sourceUrl: string;
  /** What dated copies of the page say about the price as first recorded. */
  release: {
    state: "match" | "mismatch" | "unknown";
    /** The price those copies show (null when unknown). */
    value: number | null;
    observations: PriceObservation[];
    note?: string;
  };
  current: {
    state: "same" | "changed" | "not-found";
    value: number | null;
    url: string;
    checkedAt: string;
    /** Weekly checks in a row that gave this same answer. */
    streak: number;
    note?: string;
    /** A sale price the page showed next to the regular one. Never used; "since" is for the 90-day rule. */
    sale?: { price: number; since: string };
  };
  /** Last total the exact items below added up to while the site showed that same price. Lets a review keep naming the die set after the maker changes its price. */
  confirmed?: number;
  /** The exact items this price is made of, so it can be scanned without a person. value = regular price at the last scan. */
  parts?: (PricePart & { value?: number })[];
  /** Known reasons for doubt about the page itself (moved page, different item, and so on). */
  warnings?: string[];
};

export type PriceAudit = { updatedAt: string; items: PriceAuditItem[] };

export type PriceDecision = { answer: "yes" | "no"; value: number; published: number; at: string; note?: string };
export type PriceDecisions = Record<string, PriceDecision>;

export type PriceVerdict = "confirmed" | "trusted" | "check" | "risky" | "unverified";

/** Prices are sometimes stored without cents (769 for $769.95), so within $1 is the same price. */
export const samePrice = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && Math.abs(a - b) <= 1;

/** A one-step move bigger than this usually means a different item or option, not a price rise. */
export const BIG_MOVE = 0.4;

/** A "sale" seen at every check for this long is treated as the regular price (see /pricing). */
export const SALE_LIMIT_DAYS = 90;
export const saleDays = (c: PriceAuditItem["current"]) =>
  c.sale ? Math.floor((Date.parse(c.checkedAt.slice(0, 10)) - Date.parse(c.sale.since.slice(0, 10))) / 86400000) : 0;

export const itemKey = (i: Pick<PriceAuditItem, "productId" | "fields">) => `${i.productId}.${i.fields.join("+")}`;

/**
 * How much to trust a price, and why.
 *  confirmed  = the page still shows the published price
 *  trusted    = our starting price checks out, and the new one was seen at least twice
 *  check      = nothing contradicts the change, but something is missing
 *  risky      = something contradicts it: a person must open the page
 *  unverified = the price can't be found today
 */
export function judgePrice(i: PriceAuditItem): { verdict: PriceVerdict; reasons: string[] } {
  const bad: string[] = [];
  const thin: string[] = [];
  const { release: r, current: c } = i;

  if (r.state === "mismatch") {
    bad.push(
      r.value != null && c.state === "changed" && samePrice(r.value, c.value)
        ? `The page already showed ${money(r.value)} back then, so our ${money(i.published)} was probably wrong from the start.`
        : r.value != null
        ? `A dated copy of the page showed ${money(r.value)}, not the ${money(i.published)} we published. We may be reading the wrong item.`
        : `A dated copy of the page didn't show the ${money(i.published)} we published.`,
    );
  }
  for (const w of i.warnings ?? []) bad.push(w);
  const endless = c.sale && saleDays(c) >= SALE_LIMIT_DAYS;
  if (endless) bad.push(`The ${money(c.sale!.price)} "sale" has run ${saleDays(c)} days. Under our 90-day rule, that's now the regular price.`);

  if (c.state === "not-found") return { verdict: "unverified", reasons: bad };
  if (c.state === "same") return { verdict: endless ? "risky" : "confirmed", reasons: bad };

  if (c.value == null) return { verdict: "unverified", reasons: bad };
  const move = i.published > 0 ? Math.abs(c.value - i.published) / i.published : 1;
  if (move > BIG_MOVE) bad.push(`That's a ${Math.round(move * 100)}% move, which often means a different item or option.`);
  if (r.state === "unknown") thin.push("No dated copy of the page could confirm the original price.");
  if (c.streak < 2) thin.push("The new price has only been seen once.");

  if (bad.length) return { verdict: "risky", reasons: [...bad, ...thin] };
  if (thin.length) return { verdict: "check", reasons: thin };
  return { verdict: "trusted", reasons: [`The original price checks out, and the new one was seen in ${c.streak} weekly checks in a row.`] };
}

/** A decision only counts while both prices are still the ones the owner looked at. */
export function liveDecision(i: PriceAuditItem, d: PriceDecision | undefined): PriceDecision | null {
  if (!d) return null;
  const asked = i.current.state === "changed" ? i.current.value : i.published;
  return d.value === asked && d.published === i.published ? d : null;
}

export function money(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

export const parsePrice = (v: unknown): number | null => {
  const n = parseFloat(String(v ?? "").replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : null;
};
