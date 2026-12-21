import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized, unauthorized } from "../../../../lib/adminAuth";
import { getTrafficDashboard, isTablesMissing, TRAFFIC_DDL } from "../../../../lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RANGES: Record<string, number> = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30, "90d": 24 * 90 };

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  const range = request.nextUrl.searchParams.get("range") ?? "7d";
  const hours = RANGES[range] ?? RANGES["7d"];
  try {
    const data = await getTrafficDashboard(hours);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (isTablesMissing(e)) {
      return NextResponse.json(
        {
          ok: false,
          missingTables: true,
          error: "Analytics tables are not created yet, so nothing has been recorded.",
          setupSql: TRAFFIC_DDL,
        },
        { status: 409 },
      );
    }
    const msg = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
