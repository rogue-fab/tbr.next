import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized, unauthorized } from "../../../../../lib/adminAuth";
import { getExecSummary, isTablesMissing, saveAdminVisit } from "../../../../../lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What changed since the owner last looked. Reading it does not count as a visit. */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  try {
    return NextResponse.json({ ok: true, data: await getExecSummary() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const status = isTablesMissing(e) ? 409 : 500;
    if (status === 500) console.error("[admin summary]", e);
    return NextResponse.json({ ok: false, error: "Summary is unavailable right now." }, { status });
  }
}

/** Records that the owner is looking at the dashboard (sent after 5 visible seconds). */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  try {
    await saveAdminVisit();
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin visit]", e);
    return NextResponse.json({ ok: false, error: "Could not save the visit." }, { status: 500 });
  }
}
