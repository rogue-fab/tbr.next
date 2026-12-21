import type { NextRequest } from "next/server";
import { addSecurityEvent, bump, checkIngestKey, maybeFlush } from "../../../../lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Internal endpoint: middleware.ts posts its batched request counters here
// (bots, probes, page requests) roughly once a minute per edge isolate. Guarded
// by a key derived from ADMIN_TOKEN. Nothing is written per post: counts join
// the in-memory buffer and reach Neon on the slow "edge" flush schedule.

const EDGE_METRICS = new Set(["doc", "bot", "botpath", "sus", "atk", "flood", "net", "req"]);
const MAX_BODY = 256 * 1024;

export async function POST(req: NextRequest) {
  try {
    if (!checkIngestKey(req.headers.get("x-tbr-ingest"))) return new Response(null, { status: 404 });
    const text = await req.text();
    if (text.length > MAX_BODY) return new Response(null, { status: 413 });
    const body = JSON.parse(text) as { c?: unknown; e?: unknown };
    const counters = Array.isArray(body.c) ? body.c.slice(0, 3000) : [];
    for (const row of counters) {
      if (!Array.isArray(row)) continue;
      const [metric, d1, d2, n] = row as [unknown, unknown, unknown, unknown];
      const count = Number(n);
      if (typeof metric !== "string" || !EDGE_METRICS.has(metric)) continue;
      if (!Number.isFinite(count) || count <= 0 || count > 1_000_000) continue;
      bump(metric, String(d1 ?? ""), String(d2 ?? ""), Math.round(count), 0, "edge");
    }
    const events = Array.isArray(body.e) ? body.e.slice(0, 30) : [];
    for (const ev of events) {
      if (!ev || typeof ev !== "object") continue;
      const e = ev as Record<string, unknown>;
      if (typeof e.kind !== "string") continue;
      addSecurityEvent({
        kind: e.kind,
        path: typeof e.path === "string" ? e.path : null,
        detail: typeof e.detail === "string" ? e.detail : null,
        source: typeof e.source === "string" ? e.source : null,
        ua: typeof e.ua === "string" ? e.ua : null,
        at: typeof e.at === "number" ? e.at : undefined,
      });
    }
    await maybeFlush();
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 204 });
  }
}
