// lib/priceReaders.ts: reads one exact item's REGULAR price from a maker's page. A sale price is noted, never used.
// Every reader is tied to one item (a product, a variation or a SKU), so it can't drift to a different part.
// If a page doesn't say clearly what the regular price is, the reader refuses instead of guessing.
export type PriceRead =
  /** Shopify store: the product behind the page, optionally one variant. */
  | { via: "shopify"; variant?: number }
  /** RogueFab's configurator data: a product or variation number. */
  | { via: "rf"; id: number }
  /** The product data block search engines read, optionally one SKU inside it. */
  | { via: "ld"; sku?: string }
  /** The first price after this exact text. For plain list pages. */
  | { via: "text"; after: string };

export type PricePart = { name: string; qty?: number; page: string; read: PriceRead };
export type Reading = { regular: number; sale: number | null };

export class ReadError extends Error {}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const pair = (now: number | null, was: number | null): Reading => {
  if (now == null) throw new ReadError("No price on the page for this item.");
  return was != null && was > now ? { regular: was, sale: now } : { regular: now, sale: null };
};

export function readShopify(body: string, variant?: number): Reading {
  let p: any;
  try { p = JSON.parse(body); } catch { throw new ReadError("The store didn't return product data."); }
  const list: any[] = p?.variants ?? [];
  const v = variant ? list.find((x) => Number(x.id) === variant) : list.length === 1 ? list[0] : null;
  if (!v) throw new ReadError(variant ? "That option is no longer sold." : "This product has several options now.");
  const cents = (x: unknown) => { const n = num(x); return n == null ? null : n / 100; };
  return pair(cents(v.price), cents(v.compare_at_price));
}

/** The first complete {...} block in a string, honoring quotes. */
function firstObject(s: string): string | null {
  const a = s.indexOf("{");
  let depth = 0, quoted = false;
  for (let i = a; a >= 0 && i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return s.slice(a, i + 1);
  }
  return null;
}

const scripts = (html: string) => [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({ attrs: m[1]!, body: m[2]! }));

/** RogueFab's configurator. Its sales come off in the cart, so these are list prices; "store" says if a cart sale is running. */
export function readRf(html: string, id: number): Reading & { store: string | null } {
  const raw = scripts(html).find((s) => s.body.includes('"configuratorId"'));
  let cfg: any;
  try { cfg = JSON.parse(firstObject(raw?.body ?? "") ?? ""); } catch { throw new ReadError("The configurator data isn't on the page."); }
  for (const p of Object.values<any>(cfg?.data?.products ?? {})) {
    const hit = Number(p.id) === id ? p : (p.variations ?? []).find((v: any) => Number(v.id) === id);
    if (!hit) continue;
    const s = cfg.sale;
    return { ...pair(num(hit.price), num(hit.regular_price)), store: s?.active ? `${s.label || "Cart sale"}${s.dates ? `, ${s.dates}` : ""}` : null };
  }
  throw new ReadError("That part is no longer in the configurator.");
}

export function readLd(html: string, sku?: string): Reading {
  // Only the plain product price is in this block, so any sign of a marked-down price needs a person.
  if (/class="[^"]*\b(?:old-product-price|non-discounted-price|old-price)\b|data-price-type="oldPrice"/i.test(html)) {
    throw new ReadError("The page shows a marked-down price. It needs the full check.");
  }
  const found: any[] = [];
  const walk = (o: any) => {
    if (!o || typeof o !== "object") return;
    if (/Product/.test(String(o["@type"])) && o.offers) found.push(o);
    Object.values(o).forEach(walk);
  };
  for (const s of scripts(html)) if (/ld\+json/i.test(s.attrs)) { try { walk(JSON.parse(s.body)); } catch { /* not ours */ } }
  const p = sku ? found.find((x) => String(x.sku) === sku) : found[0];
  if (!p) throw new ReadError(sku ? "That exact item is no longer on the page." : "No product data on the page.");
  const offer = Array.isArray(p.offers) ? p.offers[0] : p.offers;
  return pair(num(offer?.price), null);
}

export function readText(html: string, after: string): Reading {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&quot;|&#8243;/g, '"').replace(/&amp;/g, "&").replace(/&#0?36;/g, "$").replace(/\s+/g, " ");
  const i = text.indexOf(after);
  if (i < 0) throw new ReadError("That item's name is no longer on the page.");
  const near = text.slice(i + after.length, i + after.length + 60);
  const prices = [...near.matchAll(/\$ ?(\d[\d,]*(?:\.\d\d)?)/g)].map((m) => num(m[1])!);
  if (!prices.length) throw new ReadError("No price next to that item.");
  if (prices.length > 1 || /\b(?:sale|was|regular|reg\.|special|save)\b/i.test(near)) throw new ReadError("The page shows more than one price for this item. It needs the full check.");
  return pair(prices[0]!, null);
}

const UA = "Mozilla/5.0 (compatible; price-check/1.0)";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads every part, one page at a time per store, each page once. Never throws: failures come back as text. */
export async function readParts(parts: PricePart[], deadline: number, get: typeof fetch = fetch): Promise<Map<PricePart, (Reading & { store?: string | null }) | string>> {
  const out = new Map<PricePart, (Reading & { store?: string | null }) | string>();
  const pages = new Map<string, Promise<string>>();
  const queue = new Map<string, Promise<unknown>>();
  // Shopify limits one visitor across all of its stores, so those pages share one slow line.
  const load = (url: string, shopify: boolean) => {
    if (pages.has(url)) return pages.get(url)!;
    const host = new URL(url).host;
    const line = shopify ? "shopify" : host;
    const job = (queue.get(line) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const ask = async () => {
        const left = deadline - Date.now();
        if (left < 500) throw new ReadError("Ran out of time. Scan again in a minute.");
        return get(url, { headers: { "user-agent": UA, accept: "text/html,application/json" }, cache: "no-store", signal: AbortSignal.timeout(Math.min(12000, left)) });
      };
      if (shopify) await pause(600);
      let r = await ask();
      if (r.status === 429) { await pause(5000); r = await ask(); }
      if (r.status === 429) {
        // The store says how long to wait. Do that only when there's time left, as in the weekly check.
        const wait = (Number(r.headers.get("retry-after")) || 15) * 1000 + 1000;
        if (wait > deadline - Date.now() - 2000) throw new ReadError("The store asked us to slow down. Scan again in a minute.");
        await pause(wait);
        r = await ask();
      }
      if (!r.ok) throw new ReadError(r.status === 404 ? "The page is gone (404)." : `The store refused the scan (${r.status}).`);
      if (new URL(r.url || url).host.replace(/^www\./, "") !== host.replace(/^www\./, "")) throw new ReadError("The link now goes to a different site.");
      return r.text();
    });
    queue.set(line, job);
    pages.set(url, job);
    return job;
  };
  await Promise.all(parts.map(async (p) => {
    try {
      const u = new URL(p.page);
      if (u.protocol !== "https:") throw new ReadError("Only https pages can be scanned.");
      const r = p.read;
      const body = await load(r.via === "shopify" ? `${u.origin}/products/${u.pathname.split("/products/")[1]?.replace(/\/$/, "")}.js` : u.href.split("#")[0]!, r.via === "shopify");
      out.set(p, r.via === "shopify" ? readShopify(body, r.variant) : r.via === "rf" ? readRf(body, r.id) : r.via === "ld" ? readLd(body, r.sku) : readText(body, r.after));
    } catch (e) {
      out.set(p, e instanceof ReadError ? e.message : "The page didn't load.");
    }
  }));
  return out;
}
