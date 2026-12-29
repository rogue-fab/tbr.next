// lib/priceAuditRepo.ts — storage for the price audit (app_settings, so no schema change is needed).
//
// Two separate rows on purpose: the weekly checker writes "price_audit", the owner's answers live in
// "price_decisions". Neither can overwrite the other.
import { unstable_cache } from "next/cache";
import { sql } from "./db";
import {
  itemKey, liveDecision, parsePrice, publicChange, publicHeld, samePrice,
  type PriceAudit, type PriceChange, type PriceHeld, type PriceAuditItem, type PriceDecision, type PriceDecisions,
} from "./priceAudit";
import { autoProblems, isEdited, isFixed, mathKey, problemFields, withFix, type MathProblem, type PriceMath } from "./priceMath";
import type { PriceComment, PriceComments } from "./priceComments";
import { readParts, type Reading } from "./priceReaders";

const AUDIT_KEY = "price_audit";
const DECISIONS_KEY = "price_decisions";
const MATH_KEY = "price_math";
const COMMENTS_KEY = "price_comments";
const SCANS_KEY = "price_scans";
const HISTORY_KEY = "price_history";

async function readKey<T>(key: string): Promise<T | null> {
  const rows = await sql`select value from app_settings where key = ${key} limit 1`;
  const v = rows[0]?.value;
  return v && typeof v === "object" ? (v as T) : null;
}

export async function getPriceAudit(): Promise<PriceAudit | null> {
  // Local preview only: show a draft audit file without touching the database. Never set on Vercel.
  if (process.env.PRICE_AUDIT_FILE && !process.env.VERCEL) {
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(process.env.PRICE_AUDIT_FILE, "utf8")) as PriceAudit;
  }
  const a = await readKey<PriceAudit>(AUDIT_KEY);
  return a && Array.isArray(a.items) ? a : null;
}

/** Totals the price check read for the exact die sets named in lib/priceBasis.ts. Cached with the catalog, so visitors don't wake the database. */
export const getCheckedDiePrices = unstable_cache(
  async (): Promise<Record<string, number[]>> => {
    const out: Record<string, number[]> = {};
    for (const i of (await getPriceAudit())?.items ?? []) {
      // Items were listed but never read yet: the number can't be tied to them.
      if (i.parts?.some((p) => p.value == null)) continue;
      const seen = [i.current.state === "not-found" ? null : i.current.value, i.confirmed].filter((v): v is number => v != null);
      for (const k of i.fields) if (k.startsWith("die")) out[`${i.productId}.${k}`] = seen;
    }
    return out;
  },
  ["checked-die-prices-v2"],
  { revalidate: 3600, tags: ["catalog"] },
);

/** Save public price changes. Kept for good, one row per change. */
export async function recordPriceChanges(list: PriceChange[]): Promise<void> {
  if (!list.length) return;
  const patch = sql.json(Object.fromEntries(list.map((c) => [c.id, c])) as any);
  await sql`insert into app_settings (key, value, updated_at) values (${HISTORY_KEY}, ${patch}, now())
            on conflict (key) do update set value = app_settings.value || ${patch}, updated_at = now()`;
}

const getHistoryForReviews = unstable_cache(
  async () => ({ changes: Object.values((await readKey<Record<string, PriceChange>>(HISTORY_KEY)) ?? {}), items: (await getPriceAudit())?.items.filter((i) => publicHeld(i)) ?? [] }),
  ["review-price-history-v1"],
  { revalidate: 3600, tags: ["catalog"] },
);

/** Dated price record for one review. A price still waiting for the owner, or being corrected, is left out. */
export async function getPublicPriceHistory(p: any, pending: string[]): Promise<{ changes: PriceChange[]; held: PriceHeld[] }> {
  const { changes, items } = await getHistoryForReviews();
  return {
    changes: changes.filter((c) => c.productId === String(p.id)).sort((a, b) => b.foundAt.localeCompare(a.foundAt)),
    held: items.filter((i) => i.productId === String(p.id) && i.fields.every((k) => parsePrice(p[k]) === i.published && !pending.includes(k))).map((i) => publicHeld(i)!),
  };
}

/** Math problems and answers for the public reviews. Cached with the catalog. */
const getMathForReviews = unstable_cache(
  async () => ({ math: await getPriceMath(), decisions: await getPriceDecisions() }),
  ["review-price-math-v1"],
  { revalidate: 3600, tags: ["catalog"] },
);

/**
 * Price fields of one product that are part of an open math problem, so its review can say they're being corrected.
 * Set discounts are left out: by our standard they never count.
 */
export async function getFieldsBeingCorrected(p: any): Promise<string[]> {
  const { math, decisions } = await getMathForReviews();
  return [...new Set(currentProblems(p, math, decisions).filter((m) => !m.dismissed && m.kind !== "discount").flatMap(problemFields))] as string[];
}

/** Math problems found by reading the makers' pages (saved by the checker). */
export async function getPriceMath(): Promise<MathProblem[]> {
  if (process.env.PRICE_MATH_FILE && !process.env.VERCEL) {
    const { readFile } = await import("node:fs/promises");
    return (JSON.parse(await readFile(process.env.PRICE_MATH_FILE, "utf8")) as PriceMath).problems;
  }
  const m = await readKey<PriceMath>(MATH_KEY);
  return Array.isArray(m?.problems) ? m!.problems : [];
}

/** Problems that still apply to one live product, saved ones first. Dismissed ones are included with their answer. */
export function currentProblems(p: any, saved: MathProblem[], decisions: PriceDecisions) {
  const mine = saved.filter((m) => m.productId === String(p.id));
  return [...mine.filter((m) => !isFixed(m, p)), ...autoProblems(p, mine)].map((m) => ({ ...m, dismissed: decisions[mathKey(m.id)] ?? null, edited: isEdited(m, p) }));
}

export const getPriceDecisions = async (): Promise<PriceDecisions> => (await readKey<PriceDecisions>(DECISIONS_KEY)) ?? {};

/** Save or clear one answer without touching the others. */
export async function savePriceDecision(key: string, d: PriceDecision | null): Promise<void> {
  if (d) {
    const patch = sql.json({ [key]: d } as any);
    await sql`insert into app_settings (key, value, updated_at) values (${DECISIONS_KEY}, ${patch}, now())
              on conflict (key) do update set value = app_settings.value || ${patch}, updated_at = now()`;
  } else {
    await sql`update app_settings set value = value - ${key}::text, updated_at = now() where key = ${DECISIONS_KEY}`;
  }
}

export const getPriceComments = async (): Promise<PriceComments> => (await readKey<PriceComments>(COMMENTS_KEY)) ?? {};

/** Add one comment without touching the others. */
export async function addPriceComment(c: PriceComment): Promise<void> {
  const patch = sql.json({ [c.id]: c } as any);
  await sql`insert into app_settings (key, value, updated_at) values (${COMMENTS_KEY}, ${patch}, now())
            on conflict (key) do update set value = app_settings.value || ${patch}, updated_at = now()`;
}

export async function removePriceComment(id: string): Promise<void> {
  await sql`update app_settings set value = value - ${id}::text, updated_at = now() where key = ${COMMENTS_KEY}`;
}

export class PriceApplyError extends Error {}

export type PriceScan = { at: string; read: number; changed: string[]; onSale: string[]; failed: string[]; manual: string[]; store: string | null };
export const getPriceScans = async (): Promise<Record<string, PriceScan>> => (await readKey<Record<string, PriceScan>>(SCANS_KEY)) ?? {};

const cents = (n: number) => Math.round(n * 100) / 100;

/** Fold one scan into an item: regular price only, history kept. Pure. */
export function applyReading(i: PriceAuditItem, readings: Reading[], today: string): PriceAuditItem {
  const parts = i.parts!;
  const sum = (f: (r: Reading) => number) => cents(readings.reduce((t, r, n) => t + f(r) * (parts[n]!.qty ?? 1), 0));
  const value = sum((r) => r.regular);
  const same = samePrice(value, i.published);
  const repeat = same ? i.current.state === "same" : i.current.state === "changed" && i.current.value === value;
  const { sale: before, ...rest } = i.current;
  return {
    ...i,
    ...(same ? { confirmed: i.published } : {}),
    parts: parts.map((p, n) => ({ ...p, value: readings[n]!.regular })),
    current: {
      ...rest, state: same ? "same" : "changed", value: same ? i.published : value, url: parts[0]!.page, checkedAt: today,
      streak: repeat ? i.current.streak + (i.current.checkedAt.slice(0, 10) === today ? 0 : 1) : 1,
      ...(readings.some((r) => r.sale != null) ? { sale: { price: sum((r) => r.sale ?? r.regular), since: before?.since ?? today } } : {}),
    },
  };
}

/** Read one model's prices from the makers' pages right now. Updates the comparison only; never a product price. */
export async function scanModel(productId: string, opts: { deadline?: number; get?: typeof fetch; save?: boolean } = {}): Promise<PriceScan> {
  const mine = ((await getPriceAudit())?.items ?? []).filter((i) => i.productId === productId);
  if (!mine.length) throw new PriceApplyError("There are no prices to scan for this model.");
  const got = await readParts(mine.flatMap((i) => i.parts ?? []), opts.deadline ?? Date.now() + 45000, opts.get);
  const now = new Date().toISOString();
  const scan: PriceScan = { at: now, read: 0, changed: [], onSale: [], failed: [], manual: [], store: null };
  const fresh = new Map<string, { parts: string; readings: Reading[] }>();
  for (const i of mine) {
    if (!i.parts?.length) { scan.manual.push(i.label); continue; }
    const rs = i.parts.map((p) => got.get(p)!);
    const bad = rs.find((r): r is string => typeof r === "string");
    if (bad) { scan.failed.push(`${i.label}: ${bad}`); continue; }
    for (const r of rs) if (typeof r !== "string" && r.store) scan.store = r.store;
    fresh.set(itemKey(i), { parts: JSON.stringify(i.parts.map((p) => [p.page, p.read, p.qty])), readings: rs as Reading[] });
    const next = applyReading(i, rs as Reading[], now.slice(0, 10));
    scan.read++;
    if (next.current.state === "changed") scan.changed.push(i.label);
    if (next.current.sale) scan.onSale.push(i.label);
  }
  if (opts.save === false) return scan;
  await sql.begin(async (tx) => {
    // Re-read under a lock, so a scan and the weekly check can't undo each other.
    const rows = await tx`select value from app_settings where key = ${AUDIT_KEY} for update`;
    const audit = rows[0]?.value as PriceAudit | undefined;
    if (audit && fresh.size) {
      const items = audit.items.map((i) => {
        const f = fresh.get(itemKey(i));
        return f && i.parts && f.parts === JSON.stringify(i.parts.map((p) => [p.page, p.read, p.qty])) ? applyReading(i, f.readings, now.slice(0, 10)) : i;
      });
      await tx`update app_settings set value = ${tx.json({ ...audit, items } as any)}, updated_at = now() where key = ${AUDIT_KEY}`;
    }
    const patch = tx.json({ [productId]: scan } as any);
    await tx`insert into app_settings (key, value, updated_at) values (${SCANS_KEY}, ${patch}, now())
             on conflict (key) do update set value = app_settings.value || ${patch}, updated_at = now()`;
  });
  return scan;
}

/** Writes one approved price and its citation into a fields blob. */
export function applyPrice(fields: any, i: PriceAuditItem, today: string): any {
  const f = { ...fields, aiProposed: { ...(fields?.aiProposed ?? {}) }, verified: { ...(fields?.verified ?? {}) } };
  for (const k of i.fields) {
    f[k] = String(i.current.value);
    f[`${k}Source1`] = i.current.url;
    f[`${k}Source2`] = today;
    f[`${k}Notes`] = `Price updated from $${i.published} (recorded ${i.publishedDate})`;
    f[`${k}UserCode`] = "AI";
    f.aiProposed[k] = true;
    f.verified[k] = true; // the owner's "Yes" is the sign-off
  }
  return f;
}

/** Highest must never end up below lowest. */
export function rangeProblem(fields: any): string | null {
  for (const p of ["frame", "die", "hydraulic", "stand"]) {
    const lo = parsePrice(fields?.[`${p}PriceMin`]), hi = parsePrice(fields?.[`${p}PriceMax`]);
    if (lo != null && hi != null && hi > 0 && lo > hi) return `The lowest ${p} price ($${lo}) would be above the highest ($${hi}).`;
  }
  return null;
}

/** Publish an edited copy of one model's live fields as a new version, and carry the edit into its draft. All or nothing. */
async function publishEdit(productId: string, actor: string, edit: (live: any) => any, editDraft: (draft: any) => any): Promise<number> {
  return await sql.begin(async (tx) => {
    // One publish per model at a time, so a double click can't create two versions.
    await tx`select pg_advisory_xact_lock(hashtext(${productId}))`;
    const rows = await tx`select id, version, fields_json, score_json from product_versions
      where product_id = ${productId} and status = 'published' order by version desc, updated_at desc limit 1`;
    const pub = rows[0];
    if (!pub) throw new PriceApplyError("This model has no published version.");
    const fields = edit(pub.fields_json as any);
    const problem = rangeProblem(fields);
    if (problem) throw new PriceApplyError(`${problem} Nothing was published.`);

    const version = Number(pub.version) + 1;
    const ins = await tx`insert into product_versions (product_id, status, version, fields_json, score_json, created_by)
      values (${productId}, 'published', ${version}, ${tx.json(fields)}, ${tx.json(pub.score_json ?? {})}, ${actor}) returning id`;
    await tx`insert into product_field_evidence
        (product_version_id, field_key, source_type, url, quoted_text, how_gathered, notes, verified_by, verified_at)
      select ${ins[0]!.id}, field_key, source_type, url, quoted_text, how_gathered, notes, verified_by, verified_at
      from product_field_evidence where product_version_id = ${pub.id} and is_active = true`;

    // Carry the edit into the open draft too, or the next Publish in Products would bring the old numbers back.
    const drafts = await tx`select id, fields_json from product_versions where product_id = ${productId} and status = 'draft' for update`;
    for (const d of drafts) {
      const df = editDraft(d.fields_json as any);
      if (df !== d.fields_json) await tx`update product_versions set fields_json = ${tx.json(df)}, updated_at = now() where id = ${d.id}`;
    }
    return version;
  }) as number;
}

/**
 * Publish every price the owner answered "Yes" to for one model, as a new version.
 * Prices come from the stored audit, never from the browser.
 */
export async function publishApprovedPrices(productId: string, actor: string): Promise<{ version: number; count: number }> {
  const [audit, decisions, math] = await Promise.all([getPriceAudit(), getPriceDecisions(), getPriceMath()]);
  const items = (audit?.items ?? []).filter(
    (i) => i.productId === productId && i.current.state === "changed" && i.current.value != null &&
      liveDecision(i, decisions[itemKey(i)])?.answer === "yes",
  );
  if (!items.length) throw new PriceApplyError("No approved price changes for this model.");
  const today = new Date().toISOString().slice(0, 10);
  const version = await publishEdit(productId, actor, (live) => {
    let fields = live;
    const stuck = new Set<string>(currentProblems({ ...live, id: productId }, math, decisions).filter((m) => !m.dismissed).flatMap(problemFields));
    for (const i of items) {
      if (i.fields.some((k) => stuck.has(k))) throw new PriceApplyError(`${i.label} is part of a price math problem. Settle that first. Nothing was published.`);
      if (i.fields.some((k) => parsePrice(fields?.[k]) !== i.published)) {
        throw new PriceApplyError(`${i.label} was edited after this check, so nothing was published. Run a new price check first.`);
      }
      fields = applyPrice(fields, i, today);
    }
    return fields;
  }, (draft) => {
    let df = draft;
    for (const i of items) if (i.fields.every((k) => parsePrice(df?.[k]) === i.published)) df = applyPrice(df, i, today);
    return df;
  });
  // The price is already live, so a failed history note must not look like a failed publish.
  await recordPriceChanges(items.flatMap((i) => publicChange(i) ?? [])).catch((e) => console.error("[price history]", e));
  return { version, count: items.length };
}

/** Publish the saved fix for one math problem. Values come from the database, never from the browser. */
export async function publishMathFix(id: string, actor: string): Promise<{ version: number }> {
  const m = (await getPriceMath()).find((x) => x.id === id);
  if (!m?.fix) throw new PriceApplyError("There's no ready-made fix for this one.");
  const today = new Date().toISOString().slice(0, 10);
  const apply = (fields: any) => {
    const f = { ...withFix(m, fields), aiProposed: { ...(fields?.aiProposed ?? {}) }, verified: { ...(fields?.verified ?? {}) } };
    for (const [k, v] of Object.entries(m.fix!)) {
      Object.assign(f, { [`${k}Source1`]: v!.url, [`${k}Source2`]: today, [`${k}Notes`]: v!.note, [`${k}UserCode`]: "AI" });
      f.aiProposed[k] = true;
      f.verified[k] = true; // the owner's approval is the sign-off
    }
    return f;
  };
  const version = await publishEdit(m.productId, actor, (live) => {
    if (isFixed(m, live)) throw new PriceApplyError("This is already fixed on the live site.");
    if (isEdited(m, live)) throw new PriceApplyError("These prices were edited after the problem was found, so nothing was published.");
    return apply(live);
  }, (draft) => (isEdited(m, draft) ? draft : apply(draft)));
  return { version };
}
