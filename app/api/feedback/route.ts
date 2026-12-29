import { NextResponse, type NextRequest } from "next/server";
import { castVote, getTally } from "../../../lib/feedback";
import { isExtra, isVote } from "../../../lib/feedbackItems";
import { getClientIp } from "../../../lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });

/** GET /api/feedback?item=springback: totals, for someone who has already voted. */
export async function GET(req: NextRequest) {
  const item = req.nextUrl.searchParams.get("item");
  if (!isExtra(item)) return fail(400, "Unknown item.");
  try {
    return NextResponse.json({ ok: true, votes: await getTally(item) }, { headers: { "Cache-Control": "public, s-maxage=30" } });
  } catch {
    return fail(503, "Results aren't available right now.");
  }
}

/** POST /api/feedback { item, vote, screen }: counts one vote and returns the totals. */
export async function POST(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail(403, "Votes only count from this site.");
  const text = await req.text().catch(() => "");
  let body: any = null;
  try { body = text.length <= 200 ? JSON.parse(text) : null; } catch { /* handled below */ }
  if (!isExtra(body?.item) || !isVote(body?.vote)) return fail(400, "That isn't a valid vote.");
  try {
    const screen = typeof body.screen === "string" && /^\d{2,5}x\d{2,5}$/.test(body.screen) ? body.screen : "";
    const r = await castVote(body.item, body.vote, getClientIp(req), `${(req.headers.get("user-agent") ?? "").slice(0, 400)}|${screen}`);
    return NextResponse.json({ ok: true, ...r }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail(503, "Your vote wasn't saved. Please try again.");
  }
}
