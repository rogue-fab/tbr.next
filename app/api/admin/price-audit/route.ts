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
  PriceApplyError, getPriceAudit, getPriceDecisions, publishApprovedPrices, savePriceDecision,
} from "../../../../lib/priceAuditRepo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { headers: { "Cache-Control": "no-store" } };
const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/** Every audited price with its verdict, the owner's answer, and what publishing would do to each model. */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  try {
    const [audit, decisions, products] = await Promise.all([
      getPriceAudit(), getPriceDecisions(), getAllTubeBendersWithOverlay() as Promise<any[]>,
    ]);
    if (!audit) return NextResponse.json({ ok: true, data: null }, noStore);

    const byId = new Map(products.map((p) => [String(p.id), p]));
    const models = [...new Set(audit.items.map((i) => i.productId))].flatMap((id) => {
      const p = byId.get(id);
      if (!p) return [];
      const items = audit.items.filter((i) => i.productId === id).map((i) => ({
        ...i,
        key: itemKey(i),
        ...judgePrice(i),
        decision: liveDecision(i, decisions[itemKey(i)]),
        // The live price was edited since this check, so the comparison no longer applies.
        outdated: i.fields.some((k) => parsePrice(p[k]) !== i.published),
      }));
      const approved = items.filter((i) => !i.outdated && i.current.state === "changed" && i.decision?.answer === "yes");
      const after = { ...p };
      for (const i of approved) for (const k of i.fields) after[k] = String(i.current.value);
      const view = (x: any) => ({ entry: computeSystemPrice(x).entry ?? null, score: getProductScore(x).total });
      return [{ id, name: titleOf(p), slug: p.slug ?? id, items, approved: approved.length, before: view(p), after: view(after) }];
    });
    return NextResponse.json({ ok: true, data: { updatedAt: audit.updatedAt, models } }, noStore);
  } catch (e) {
    console.error("[price audit]", e);
    return fail("Prices are unavailable right now.", 500);
  }
}

/** {action:"answer", key, answer:"yes"|"no"|null, value, note?} or {action:"publish", productId} */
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
