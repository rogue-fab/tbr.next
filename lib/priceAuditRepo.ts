// lib/priceAuditRepo.ts — storage for the price audit (app_settings, so no schema change is needed).
//
// Two separate rows on purpose: the weekly checker writes "price_audit", the owner's answers live in
// "price_decisions". Neither can overwrite the other.
import { sql } from "./db";
import {
  itemKey, liveDecision, parsePrice,
  type PriceAudit, type PriceAuditItem, type PriceDecision, type PriceDecisions,
} from "./priceAudit";
import { autoProblems, isEdited, isFixed, mathKey, problemFields, withFix, type MathProblem, type PriceMath } from "./priceMath";
import type { PriceComment, PriceComments } from "./priceComments";

const AUDIT_KEY = "price_audit";
const DECISIONS_KEY = "price_decisions";
const MATH_KEY = "price_math";
const COMMENTS_KEY = "price_comments";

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
