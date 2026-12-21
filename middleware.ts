import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { classifyAttack, classifyUa } from "./lib/trafficClassify";

/**
 * 1) Admin API guard (fail-closed), unchanged:
 *    - Allows /api/admin/* only when admin is configured (ADMIN_TOKEN present).
 *    - Optional hard kill-switch via DISABLE_ADMIN_ENDPOINTS.
 *    Actual auth (token verification) is enforced inside the /api/admin routes.
 *
 * 2) Traffic observer (fail-open, never delays a response):
 *    Classifies each page request (human-looking browser / known bot / probe /
 *    attack string / flood) with cheap string tests and adds it to an in-memory
 *    counter for this edge isolate. About once a minute the counters are posted
 *    in ONE background request (event.waitUntil) to /api/track/ingest, which
 *    batches them further before touching the database. No per-request DB work,
 *    no cookies, no stored IPs. Static assets and /_next are excluded by the
 *    matcher below, so they never run this code.
 */
export function middleware(req: NextRequest, event: NextFetchEvent) {
  const { pathname } = req.nextUrl;

  try {
    observe(req, event);
  } catch {
    /* analytics must never break a request */
  }

  // Only guard admin routes
  if (!pathname.startsWith("/api/admin")) return NextResponse.next();

  // Explicit kill switch (useful for incident response)
  const disabled =
    process.env.DISABLE_ADMIN_ENDPOINTS === "1" ||
    process.env.DISABLE_ADMIN_ENDPOINTS === "true";
  if (disabled) {
    return NextResponse.json(
      { error: "Admin endpoints are disabled in this environment." },
      { status: 403 },
    );
  }

  // Fail closed unless admin is configured for this environment
  const hasToken = Boolean(process.env.ADMIN_TOKEN && process.env.ADMIN_TOKEN.trim());
  if (!hasToken) {
    return NextResponse.json(
      { error: "Admin endpoints are not configured in this environment." },
      { status: 403 },
    );
  }
  return NextResponse.next();
}

// ---------------------------------------------------------------------------
// Traffic observer (per-isolate buffer)

const SHIP_MS = 60_000;
const FLOOD_PER_MIN = 120;
const MAX_KEYS = 1500;
const MAX_EVENTS = 30;

type PendingEvent = { kind: string; path: string; detail: string | null; ip: string; ua: string; at: number };

let counters = new Map<string, [string, string, string, number]>();
let events: PendingEvent[] = [];
let lastShip = 0;
let floodMinute = 0;
const perSource = new Map<string, number>();

function bump(metric: string, d1: string, d2 = "", n = 1) {
  let a = d1.slice(0, 160);
  let b = d2.slice(0, 160);
  let key = `${metric}|${a}|${b}`;
  if (!counters.has(key) && counters.size >= MAX_KEYS) {
    a = "(other)";
    b = "";
    key = `${metric}|${a}|${b}`;
  }
  const c = counters.get(key);
  if (c) c[3] += n;
  else counters.set(key, [metric, a, b, n]);
}

function sample(e: PendingEvent) {
  if (events.length >= MAX_EVENTS) return;
  let same = 0;
  for (const x of events) if (x.kind === e.kind) same++;
  if (same < 5) events.push(e);
}

function observe(req: NextRequest, event: NextFetchEvent) {
  const { pathname, search } = req.nextUrl;
  const h = req.headers;

  // Client-side navigations / prefetches (React Server Component payloads) are
  // not page loads; skip them so "page requests" means real document loads.
  if (h.get("rsc") === "1" || h.has("next-router-prefetch") || h.get("purpose") === "prefetch" || req.nextUrl.searchParams.has("_rsc")) {
    return;
  }

  const ua = h.get("user-agent") || "";
  const ip = req.ip || (h.get("x-forwarded-for") || "").split(",")[0].trim() || "";
  const country = req.geo?.country || h.get("x-vercel-ip-country") || "";
  const path = pathname.slice(0, 120);
  const now = Date.now();

  bump("req", "all");

  // Floods: one source sending very fast (counted per isolate, so a lower bound).
  const minute = Math.floor(now / 60_000);
  if (minute !== floodMinute) {
    floodMinute = minute;
    perSource.clear();
  }
  if (ip) {
    const n = (perSource.get(ip) ?? 0) + 1;
    if (perSource.size < 5000 || perSource.has(ip)) perSource.set(ip, n);
    if (n === FLOOD_PER_MIN) {
      bump("atk", "flood", path.slice(0, 80));
      sample({ kind: "flood", path, detail: `${FLOOD_PER_MIN}+ requests in one minute from one source`, ip, ua, at: now });
    }
  }

  // Probes and attack strings.
  const attack = classifyAttack(pathname, search);
  if (attack) {
    bump("atk", attack, path.slice(0, 80));
    sample({ kind: attack, path, detail: search ? search.slice(0, 200) : null, ip, ua, at: now });
  }

  // Admin API hits without any session cookie (scanners poking the admin).
  if (pathname.startsWith("/api/admin") && pathname !== "/api/admin/auth" && !req.cookies.has("admin_token")) {
    bump("atk", "admin_probe", path.slice(0, 80));
  }

  const cls = classifyUa(ua, country);
  if (cls.suspicious) {
    bump("sus", cls.suspicious);
    if (cls.suspicious === "claims_major_bot_outside_us") {
      bump("atk", "fake_bot", path.slice(0, 80));
      sample({ kind: "fake_bot", path, detail: `claims ${cls.name} from ${country}`, ip, ua, at: now });
    }
  }
  if (cls.category === "scanner") bump("atk", "scanner_ua", path.slice(0, 80));

  if (cls.category !== "human") {
    bump("bot", cls.name, cls.category);
    bump("botpath", cls.name, path);
  } else if (
    req.method === "GET" &&
    !attack &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/admin") &&
    (h.get("sec-fetch-dest") === "document" || (h.get("accept") || "").includes("text/html"))
  ) {
    // A human-looking browser loading a page. Compared with JS beacons to
    // estimate visitors we can't see (blockers, no-JS, disguised bots).
    bump("doc", path);
  }

  maybeShip(req, event, now);
}

function maybeShip(req: NextRequest, event: NextFetchEvent, now: number) {
  if (counters.size === 0 && events.length === 0) return;
  if (now - lastShip < SHIP_MS && counters.size < MAX_KEYS) return;
  lastShip = now;
  const c = [...counters.values()];
  const ev = events;
  counters = new Map();
  events = [];
  event.waitUntil(ship(req.nextUrl.origin, c, ev).catch(() => {}));
}

// --- Background shipping (runs after the response is sent) -----------------

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

let keyCache: Promise<string> | null = null;
function ingestKey(): Promise<string> | null {
  const secret = process.env.ADMIN_TOKEN?.trim();
  if (!secret) return null;
  return (keyCache ??= crypto.subtle.digest("SHA-256", enc.encode(`tbr-ingest:${secret}`)).then(hex));
}

let saltDay = "";
let saltCache: Promise<string> | null = null;
/** Same daily-rotating scheme as dailyVisitorHash(ip, "") in lib/analytics.ts. */
async function sourceHash(ip: string): Promise<string | null> {
  const secret = process.env.ADMIN_TOKEN?.trim();
  if (!secret || !ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  if (day !== saltDay || !saltCache) {
    saltDay = day;
    saltCache = crypto.subtle
      .importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      .then((k) => crypto.subtle.sign("HMAC", k, enc.encode(`page_views:${day}`)))
      .then(hex);
  }
  const salt = await saltCache;
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(`${salt}|${ip}|`))).slice(0, 16);
}

async function ship(origin: string, c: [string, string, string, number][], ev: PendingEvent[]) {
  const keyP = ingestKey();
  if (!keyP) return;
  const key = await keyP;
  const outEvents: { kind: string; path: string; detail: string | null; source: string | null; ua: string; at: number }[] = [];
  for (const e of ev) {
    const source = await sourceHash(e.ip);
    if (e.kind === "flood" && source) c.push(["flood", source, "", FLOOD_PER_MIN]);
    outEvents.push({ kind: e.kind, path: e.path, detail: e.detail, source, ua: e.ua.slice(0, 200), at: e.at });
  }
  await fetch(`${origin}/api/track/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tbr-ingest": key },
    body: JSON.stringify({ c, e: outEvents }),
    cache: "no-store",
  });
}

// Runs on pages and API routes, but NEVER on /_next (JS/CSS/images), static
// files, images, or the analytics endpoints themselves.
export const config = {
  matcher: [
    "/((?!_next/|api/track|favicon\\.ico|favicon\\.svg|apple-touch-icon\\.png|icon\\.svg|images/|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|map|woff2?|ttf|otf|eot|mp4|webm|pdf)$).*)",
  ],
};
