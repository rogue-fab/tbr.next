import type { NextRequest } from "next/server";
import { addSecurityEvent, addVisitor, bump, dailyVisitorHash, maybeFlush, WPM_ORDER, SCROLL_ORDER } from "../../../lib/analytics";
import { browserFamily, classifyUa, deviceClass, osFamily } from "../../../lib/trafficClassify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// First-party analytics beacon (views, engagement, outbound clicks). Public (no
// auth); never stores IPs or PII. Counts go into an in-memory buffer that is
// flushed to Neon in batches (see lib/analytics.ts). Always answers 204 fast and
// never surfaces an error to the page.

const MAX_BODY = 4096;
const PER_SOURCE_PER_MIN = 60;

// Per-instance flood guard for the beacon itself (raw IPs live only in memory
// for at most a minute and are never written anywhere).
let rlMinute = 0;
const rl = new Map<string, number>();

// Network-owner headers, if the host ever provides one (Vercel doesn't by default).
const NETWORK_HEADERS = ["x-vercel-ip-as-name", "x-vercel-ip-org", "x-asn-org", "cf-asn-org"];

const done = () => new Response(null, { status: 204 });

function clip(v: unknown, n: number): string {
  return String(v ?? "").trim().slice(0, n);
}

function num(v: unknown, min: number, max: number): number | null {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : null;
}

function tzOffsetMinutes(tz: string): number | null {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    if (!part) return null;
    const m = /GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?/.exec(part);
    if (!m) return null;
    if (!m[1]) return 0;
    const v = Number(m[2]) * 60 + Number(m[3] ?? 0);
    return m[1] === "-" ? -v : v;
  } catch {
    return null;
  }
}

function hostOf(raw: unknown): string | null {
  try {
    const host = new URL(String(raw ?? "").trim()).host;
    return host ? host.slice(0, 120).toLowerCase() : null;
  } catch {
    return null;
  }
}

function validPath(p: string): boolean {
  return p.startsWith("/") && !p.startsWith("//") && p.length <= 300 && !/[\s<>"'`]/.test(p);
}

export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get("user-agent") || "";
    const ip = req.ip || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "";

    // Beacon abuse guard: too many beacons from one source in a minute.
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== rlMinute) {
      rlMinute = minute;
      rl.clear();
    }
    const hits = (rl.get(ip) ?? 0) + 1;
    if (rl.size < 10_000) rl.set(ip, hits);
    if (hits > PER_SOURCE_PER_MIN) {
      if (hits === PER_SOURCE_PER_MIN + 1) {
        bump("atk", "beacon_abuse", "/api/track", 1, 0, "edge");
        addSecurityEvent({ kind: "beacon_abuse", path: "/api/track", detail: `>${PER_SOURCE_PER_MIN} beacons/min`, source: dailyVisitorHash(ip, ""), ua });
      }
      return done();
    }

    const text = await req.text();
    const site = req.headers.get("sec-fetch-site");
    let body: Record<string, unknown> | null = null;
    if (text.length <= MAX_BODY && site !== "cross-site") {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
      } catch {
        body = null;
      }
    }
    const t = body?.t;
    const path = clip(body?.p, 300);
    if (!body || (t !== "v" && t !== "e" && t !== "o") || !validPath(path)) {
      bump("atk", "bad_beacon", "/api/track", 1, 0, "edge");
      addSecurityEvent({
        kind: "bad_beacon",
        path: "/api/track",
        detail: site === "cross-site" ? "cross-site post" : `invalid payload (${text.length} bytes)`,
        source: dailyVisitorHash(ip, ""),
        ua,
      });
      await maybeFlush();
      return done();
    }
    // Don't track the admin or API surfaces.
    if (path.startsWith("/admin") || path.startsWith("/api")) return done();

    const country = req.headers.get("x-vercel-ip-country") || req.geo?.country || "";
    const cls = classifyUa(ua, country);

    // Robots that execute JavaScript (e.g. Googlebot's renderer) still send
    // beacons: count them separately, never as humans.
    if (cls.category !== "human") {
      if (t === "v") bump("jsbot", cls.name);
      await maybeFlush();
      return done();
    }
    if (body.wd === 1) {
      if (t === "v") bump("sig", "webdriver");
      await maybeFlush();
      return done();
    }

    if (t === "v") {
      const landing = body.n === "l";
      bump("view", path);
      if (landing) bump("land", path);

      const selfHost = (req.headers.get("host") ?? "").toLowerCase().replace(/^www\./, "");
      let ref = hostOf(body.r);
      if (ref && selfHost && (ref === selfHost || ref.endsWith(`.${selfHost}`))) ref = null;
      // Referrers only matter for landings; in-site navigations carry our own host.
      if (landing) bump("ref", ref ?? "");

      const us = clip(body.us, 60).toLowerCase();
      if (us) bump("utm", us, clip(body.uc, 80).toLowerCase());
      bump("country", country);
      bump("device", deviceClass(ua));
      bump("browser", browserFamily(ua));
      bump("os", osFamily(ua));

      if (body.gpc === 1) bump("sig", "gpc");
      if (body.dnt === 1) bump("sig", "dnt");
      if (body.ck === 0) bump("sig", "cookies_off");

      // VPN / proxy estimate: browser clock zone vs network location zone.
      const netTz = req.headers.get("x-vercel-ip-timezone");
      const tz = clip(body.tz, 64);
      if (netTz && tz) {
        const a = tzOffsetMinutes(tz);
        const b = tzOffsetMinutes(netTz);
        if (a !== null && b !== null) {
          bump("sig", "tz_checked");
          if (Math.abs(a - b) >= 120) bump("sig", "tz_mismatch");
        }
      }
      for (const h of NETWORK_HEADERS) {
        const org = req.headers.get(h);
        if (org) {
          bump("net", clip(org, 80), "human");
          break;
        }
      }
      // IP is used only to compute today's anonymous hash, then discarded.
      addVisitor(dailyVisitorHash(ip, ua));
    } else if (t === "e") {
      const active = num(body.a, 0, 2 * 3_600_000) ?? 0;
      const scroll = num(body.s, 0, 100) ?? 0;
      const words = num(body.w, 0, 100_000) ?? 0;
      const inter = num(body.i, 0, 100_000) ?? 0;
      if (body.ab === 0 || body.ab === 1) {
        bump("sig", "bait_checked");
        if (body.ab === 1) bump("sig", "adblock_bait");
      }
      if (body.c === 1) {
        // Continuation (visitor came back to the same page): add time only.
        if (active >= 1000) bump("eng", path, "", 0, active);
      } else if (active >= 1000) {
        bump("eng", path, "", 1, active);
        bump("scroll", path, "", 1, scroll);
        bump("scrollb", SCROLL_ORDER[Math.min(3, Math.floor(scroll / 25))]);
        if (active < 10_000) bump("quick", path);
        // Reading speed, only for likely humans who actually interacted.
        if (words >= 150 && active >= 10_000 && inter >= 2) {
          const effWords = (words * Math.max(scroll, 10)) / 100;
          const wpm = effWords / (active / 60_000);
          const bucket = wpm < 100 ? 0 : wpm < 250 ? 1 : wpm < 450 ? 2 : wpm < 900 ? 3 : 4;
          bump("wpmb", WPM_ORDER[bucket]);
          if (bucket < 4) bump("wpm", path, "", 1, Math.round(wpm));
        }
      }
    } else {
      const target = hostOf(body.h);
      if (target) bump("out", target, path);
    }

    await maybeFlush();
    return done();
  } catch {
    return done();
  }
}
