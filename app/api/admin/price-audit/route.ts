import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { isAuthorized, unauthorized } from "../../../../lib/adminAuth";
import { enforceRateLimit, getClientId, ratelimitAdminWrite } from "../../../../lib/rateLimit";
import { CATALOG_CACHE_TAG, getAllTubeBendersWithOverlay } from "../../../../lib/catalogOverlay";
import { getProductScore } from "../../../../lib/scoring";
import { computeSystemPrice } from "../../../../lib/systemPrice";
import { titleOf } from "../../../../lib/ids";
import { itemKey, judgePrice, liveDecision, parsePrice } from "../../../../lib/priceAudit";
import {
  PriceApplyError, addPriceComment, currentProblems, getPriceAudit, getPriceComments, getPriceDecisions, getPriceMath, getPriceScans,
  publishApprovedPrices, publishMathFix, removePriceComment, savePriceDecision, scanModel,
} from "../../../../lib/priceAuditRepo";
import { GENERAL, MAX_COMMENT, commentThreads } from "../../../../lib/priceComments";
import { dieTarget, priceLines } from "../../../../lib/priceBasis";
import { mathKey, mathSums, problemFields, withFix } from "../../../../lib/priceMath";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // a scan reads several slow pages

const noStore = { headers: { "Cache-Control": "no-store" } };
const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/** What a comment is about, with the numbers as they stand right now. Null if that item is gone. */
async function commentSubject(target: string): Promise<{ title: string; context: string } | null> {
  if (target === GENERAL) return { title: "General", context: "" };
  const products = (await getAllTubeBendersWithOverlay()) as any[];
  const item = (await getPriceAudit())?.items.find((i) => itemKey(i) === target);
  if (item) {
    const p = products.find((x) => String(x.id) === item.productId);
    const now = item.current.state !== "not-found" && item.current.value != null ? `$${item.current.value}` : "not found";
    return { title: `${p ? titleOf(p) : item.productId}: ${item.label}`, context: `We published $${item.published}. The page shows ${now}, checked ${item.current.checkedAt.slice(0, 10)}.` };
  }
  const saved = await getPriceMath();
  for (const p of products.filter((x) => x.active)) {
    const m = currentProblems(p, saved, {}).find((x) => mathKey(x.id) === target);
    if (m) {
      const context = mathSums(m, p).map((s) => `${s.end === "lowest" ? "Starting" : "Highest"} price: site adds $${s.nowTotal}${s.fixedTotal != null ? `, should be $${s.fixedTotal}` : ""}.`).join(" ");
      return { title: `${titleOf(p)}: ${m.title}`, context };
    }
  }
  return null;
}

/** Every audited price with its verdict, the owner's answer, and what publishing would do to each model. */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  try {
    const [audit, decisions, saved, products] = await Promise.all([
      getPriceAudit(), getPriceDecisions(), getPriceMath(), getAllTubeBendersWithOverlay() as Promise<any[]>,
    ]);
    if (!audit) return NextResponse.json({ ok: true, data: null }, noStore);
    const threads = commentThreads(await getPriceComments());
    const scans = await getPriceScans();

    const byId = new Map(products.map((p) => [String(p.id), p]));
    const view = (x: any) => ({ entry: computeSystemPrice(x).entry ?? null, score: getProductScore(x).total });
    const math = products.filter((p) => p.active).flatMap((p) => currentProblems(p, saved, decisions).map((m) => ({
      id: m.id, key: mathKey(m.id), productId: m.productId, name: titleOf(p), kind: m.kind, title: m.title, why: m.why, links: m.links,
      canFix: !!m.fix && !m.edited, edited: m.edited, dismissed: m.dismissed ? { note: m.dismissed.note } : null,
      sums: mathSums(m, p), before: view(p), after: m.fix ? view(withFix(m, p)) : null, fields: problemFields(m),
    })));
    // Biggest effect first: score, then starting price.
    const effect = (m: (typeof math)[number]) => (m.after ? Math.abs((m.after.score ?? 0) - (m.before.score ?? 0)) * 1e6 + Math.abs((m.after.entry ?? 0) - (m.before.entry ?? 0)) : 0);
    math.sort((a, b) => effect(b) - effect(a));
    const stuck = new Set(math.filter((m) => !m.dismissed).flatMap((m) => m.fields.map((f) => `${m.productId}.${f}`)));
    const models = [...new Set(audit.items.map((i) => i.productId))].flatMap((id) => {
      const p = byId.get(id);
      if (!p) return [];
      const items = audit.items.filter((i) => i.productId === id).map((i) => ({
        ...i,
        key: itemKey(i),
        ...judgePrice(i),
        decision: liveDecision(i, decisions[itemKey(i)]),
        // The live price was edited since this check, so the comparison no longer applies.
        mathProblem: i.fields.some((k) => stuck.has(`${id}.${k}`)),
        outdated: i.fields.some((k) => parsePrice(p[k]) !== i.published),
      }));
      const approved = items.filter((i) => !i.outdated && !i.mathProblem && i.current.state === "changed" && i.decision?.answer === "yes");
      const after = { ...p };
      for (const i of approved) for (const k of i.fields) after[k] = String(i.current.value);
      return [{ id, name: titleOf(p), slug: p.slug ?? id, scan: scans[id] ?? null, items, approved: approved.length, before: view(p), after: view(after), lines: { Min: priceLines(p, "Min"), Max: priceLines(p, "Max") }, dies: dieTarget(id) }];
    });
    return NextResponse.json({ ok: true, data: { updatedAt: audit.updatedAt, models, math, threads } }, noStore);
  } catch (e) {
    console.error("[price audit]", e);
    return fail("Prices are unavailable right now.", 500);
  }
}

/** {action:"answer", key, answer:"yes"|"no"|null, value, note?} {action:"publish", productId},
 *  {action:"math-fix", id}, {action:"math-dismiss", id, dismissed, note?},
 *  {action:"scan", productId},
 *  {action:"comment", target, text} or {action:"comment-remove", id} */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  const client = getClientId(request);
  const limit = await enforceRateLimit(ratelimitAdminWrite, ["admin_api_write", client, "price_audit"]);
  if (!limit.ok) return fail("Too many requests. Wait a minute and try again.", 429);
  const body = await request.json().catch(() => null);

  try {
    if (body?.action === "answer") {
      const item = (await getPriceAudit())?.items.find((i) => itemKey(i) === body.key);
      if (!item) return fail("That price is no longer in the latest check. Reload the page.", 404);
      if (body.answer === null) {
        await savePriceDecision(body.key, null);
        return NextResponse.json({ ok: true });
      }
      if (body.answer !== "yes" && body.answer !== "no") return fail("Answer must be yes or no.", 400);
      const asked = item.current.state === "changed" ? item.current.value : item.published;
      // Refuse if a new check changed the price between loading the page and clicking.
      if (asked == null || body.value !== asked) return fail("This price changed since you loaded the page. Reload and look again.", 409);
      await savePriceDecision(body.key, {
        answer: body.answer, value: asked, published: item.published, at: new Date().toISOString(),
        ...(typeof body.note === "string" && body.note.trim() ? { note: body.note.trim().slice(0, 300) } : {}),
      });
      return NextResponse.json({ ok: true });
    }

    if (body?.action === "math-dismiss" && typeof body.id === "string") {
      const [saved, products] = await Promise.all([getPriceMath(), getAllTubeBendersWithOverlay() as Promise<any[]>]);
      const known = products.filter((p) => p.active).some((p) => currentProblems(p, saved, {}).some((m) => m.id === body.id));
      if (!known) return fail("That problem is already gone. Reload the page.", 404);
      await savePriceDecision(mathKey(body.id), body.dismissed === false ? null : {
        answer: "no", value: 0, published: 0, at: new Date().toISOString(),
        ...(typeof body.note === "string" && body.note.trim() ? { note: body.note.trim().slice(0, 300) } : {}),
      });
      return NextResponse.json({ ok: true });
    }

    if (body?.action === "scan" && typeof body.productId === "string") {
      const last = (await getPriceScans())[body.productId];
      if (last && Date.now() - Date.parse(last.at) < 60_000) return fail("This model was scanned less than a minute ago.", 429);
      return NextResponse.json({ ok: true, data: await scanModel(body.productId) });
    }

    if (body?.action === "comment" && typeof body.target === "string") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) return fail("Write something first.", 400);
      if (text.length > MAX_COMMENT) return fail(`Keep it under ${MAX_COMMENT} characters.`, 400);
      // A reply in a thread whose item is already settled still belongs to that thread.
      const earlier = Object.values(await getPriceComments()).find((c) => c.target === body.target);
      const subject = (await commentSubject(body.target)) ?? (earlier ? { title: earlier.title, context: "Written after this was settled." } : null);
      if (!subject) return fail("That item is already gone. Reload the page, or leave a general comment.", 404);
      await addPriceComment({ id: randomUUID(), target: body.target, ...subject, text, from: "owner", at: new Date().toISOString() });
      return NextResponse.json({ ok: true });
    }

    if (body?.action === "comment-remove" && typeof body.id === "string") {
      const all = await getPriceComments();
      const c = Object.prototype.hasOwnProperty.call(all, body.id) ? all[body.id] : null;
      if (!c || c.from !== "owner") return fail("That comment is already gone. Reload the page.", 404);
      if (Object.values(all).some((x) => x.target === c.target && x.from === "claude" && x.at > c.at)) return fail("This one already has a reply, so it stays on record.", 409);
      await removePriceComment(c.id);
      return NextResponse.json({ ok: true });
    }

    if (body?.action === "math-fix" && typeof body.id === "string") {
      const r = await publishMathFix(body.id, `admin:${client} (price math)`);
      revalidateTag(CATALOG_CACHE_TAG);
      revalidatePath("/", "layout");
      return NextResponse.json({ ok: true, data: r });
    }

    if (body?.action === "publish" && typeof body.productId === "string") {
      const r = await publishApprovedPrices(body.productId, `admin:${client} (price check)`);
      revalidateTag(CATALOG_CACHE_TAG);
      revalidatePath("/", "layout");
      return NextResponse.json({ ok: true, data: r });
    }
    return fail("Unknown action.", 400);
  } catch (e) {
    if (e instanceof PriceApplyError) return fail(e.message, 409);
    console.error("[price audit]", e);
    return fail("That didn't save. Nothing was changed.", 500);
  }
}
