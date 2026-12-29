import { NextResponse, type NextRequest } from "next/server";
import { isAuthorized, unauthorized } from "../../../../lib/adminAuth";
import { allFeedback } from "../../../../lib/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) return unauthorized();
  try {
    return NextResponse.json({ ok: true, items: await allFeedback() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unknown error" }, { status: 500 });
  }
}
