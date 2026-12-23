// lib/analytics.ts
//
// First-party, privacy-respecting traffic + security analytics for the admin
// "Analytics" dashboard.
//
// PRIVACY: no cookies, no stored IP addresses, no PII. Visitors are counted
// with a DAILY-ROTATING anonymous hash: sha256(daily secret + IP + user agent).
// The daily secret is derived from ADMIN_TOKEN and the UTC date and is never
// stored, so the same person can't be linked across days (the Plausible method).
//
// NEON COST: every database statement wakes the Neon compute, which then stays
// up ~5 minutes. So nothing here writes a row per request. Each server instance
// keeps small in-memory COUNTERS (hour x metric x dimension) and flushes them as
// ONE multi-row upsert:
//   - human beacons: at most once per ANALYTICS_FLUSH_SECONDS (default 60) per
//     instance; a quiet instance flushes the first event right away so a lone
//     visit isn't stranded in memory.
//   - edge (middleware) counters for bots / probes / page requests: at most once
//     per ANALYTICS_EDGE_FLUSH_SECONDS (default 1800), unless a human flush is
//     happening anyway (then they ride along for free).
//   - detailed security examples are SAMPLED (a few rows per flush).
// If the tables don't exist yet, the instance backs off for an hour instead of
// retrying (and waking Neon) on every page view.
//
// Requires (owner runs once in the Neon SQL editor, as the owner role):
export const TRAFFIC_DDL = `-- TBR traffic & security analytics (safe to re-run)
create table if not exists tbr_traffic_hourly (
  hour   timestamptz not null,
  metric text not null,
  d1     text not null default '',
  d2     text not null default '',
  n      bigint not null default 0,
  total  double precision not null default 0,
  primary key (hour, metric, d1, d2)
);
create index if not exists tbr_traffic_hourly_metric_hour_idx on tbr_traffic_hourly (metric, hour);

create table if not exists tbr_visitor_daily (
  day     date not null,
  visitor text not null,
  views   integer not null default 0,
  primary key (day, visitor)
);

create table if not exists tbr_security_events (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  kind   text not null,
  path   text,
  detail text,
  source text,
  ua     text
);
create index if not exists tbr_security_events_at_idx on tbr_security_events (at desc);

grant select, insert, update, delete on tbr_traffic_hourly, tbr_visitor_daily, tbr_security_events to robot_app;
grant usage, select on sequence tbr_security_events_id_seq to robot_app;`;

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { baselineFor, buildExecSummary, normalizeVisit, recordVisit, summaryWindow, type AdminVisit, type ExecSummary, type SummaryRow } from "./execSummary";
import { ATTACK_LABELS, CATEGORY_LABELS, isKnownGoodCategory, type BotCategory } from "./trafficClassify";

// ---------------------------------------------------------------------------
// Hashing helpers

/** Anonymous visitor id for TODAY only. Returns null when no secret is configured. */
export function dailyVisitorHash(ip: string, ua: string): string | null {
  const secret = process.env.ADMIN_TOKEN?.trim();
  if (!secret || !ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  const dailySalt = createHmac("sha256", secret).update(`page_views:${day}`).digest("hex");
  return createHash("sha256").update(`${dailySalt}|${ip}|${ua}`).digest("hex").slice(0, 16);
}

/** Shared secret middleware uses to post counters to /api/track/ingest. */
export function ingestKey(): string | null {
  const secret = process.env.ADMIN_TOKEN?.trim();
  if (!secret) return null;
  return createHash("sha256").update(`tbr-ingest:${secret}`).digest("hex");
}

export function checkIngestKey(given: string | null): boolean {
  const want = ingestKey();
  if (!want || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Local testing only: ANALYTICS_DEMO=1 (seeded) | empty | missing. Never touches the DB. */
export function demoMode(): "seeded" | "empty" | "missing" | null {
  const v = (process.env.ANALYTICS_DEMO ?? "").trim().toLowerCase();
  if (!v || v === "0" || v === "false") return null;
  if (v === "empty") return "empty";
  if (v === "missing") return "missing";
  return "seeded";
}

// ---------------------------------------------------------------------------
// In-memory buffer (per server instance)

type Counter = { hour: Date; metric: string; d1: string; d2: string; n: number; total: number };
type SecEvent = { at: Date; kind: string; path: string | null; detail: string | null; source: string | null; ua: string | null };

const MAX_KEYS = 2500; // beyond this, new dimension values collapse to "(other)"
const MAX_EVENTS_PER_FLUSH = 30;
const MAX_EVENTS_PER_KIND = 6;
const MISSING_TABLE_BACKOFF_MS = 60 * 60 * 1000;

type BufState = {
  counters: Map<string, Counter>;
  visitors: Map<string, { day: string; visitor: string; views: number }>;
  events: SecEvent[];
  eventsPerKind: Map<string, number>;
  pendingHuman: boolean;
  oldestEdgeAt: number;
  lastFlushAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  flushing: Promise<void> | null;
  tablesMissingUntil: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __tbr_traffic_buf__: BufState | undefined;
}

const S: BufState = (globalThis.__tbr_traffic_buf__ ??= {
  counters: new Map(),
  visitors: new Map(),
  events: [],
  eventsPerKind: new Map(),
  pendingHuman: false,
  oldestEdgeAt: 0,
  lastFlushAt: 0,
  timer: null,
  flushing: null,
  tablesMissingUntil: 0,
});

function envSeconds(name: string, dflt: number, min: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= min ? v : dflt;
}
export const humanFlushSeconds = () => envSeconds("ANALYTICS_FLUSH_SECONDS", 60, 5);
export const edgeFlushSeconds = () => envSeconds("ANALYTICS_EDGE_FLUSH_SECONDS", 1800, 30);

function hourOf(ms: number): Date {
  return new Date(Math.floor(ms / 3_600_000) * 3_600_000);
}

const clipDim = (s: unknown, n = 160) => String(s ?? "").slice(0, n);

export type Lane = "human" | "edge";

/** Add to a counter. Cheap, synchronous, never throws. */
export function bump(metric: string, d1: unknown = "", d2: unknown = "", n = 1, total = 0, lane: Lane = "human"): void {
  if (S.tablesMissingUntil > Date.now()) return; // nowhere to write; don't hold memory
  if (!Number.isFinite(n) || !Number.isFinite(total)) return;
  const hour = hourOf(Date.now());
  let a = clipDim(d1);
  let b = clipDim(d2);
  let key = `${hour.getTime()}|${metric}|${a}|${b}`;
  if (!S.counters.has(key) && S.counters.size >= MAX_KEYS) {
    a = "(other)";
    b = "";
    key = `${hour.getTime()}|${metric}|${a}|${b}`;
  }
  const c = S.counters.get(key);
  if (c) {
    c.n += n;
    c.total += total;
  } else {
    S.counters.set(key, { hour, metric, d1: a, d2: b, n, total });
  }
  if (lane === "human") S.pendingHuman = true;
  else if (!S.oldestEdgeAt) S.oldestEdgeAt = Date.now();
}

export function addVisitor(hash: string | null): void {
  if (!hash || S.tablesMissingUntil > Date.now()) return;
  const day = new Date().toISOString().slice(0, 10);
  const key = `${day}|${hash}`;
  const v = S.visitors.get(key);
  if (v) v.views += 1;
  else if (S.visitors.size < 20_000) S.visitors.set(key, { day, visitor: hash, views: 1 });
}

/** Keep a SAMPLE of notable security events (a few per kind per flush). */
export function addSecurityEvent(e: { kind: string; path?: string | null; detail?: string | null; source?: string | null; ua?: string | null; at?: number }): void {
  if (S.tablesMissingUntil > Date.now()) return;
  if (S.events.length >= MAX_EVENTS_PER_FLUSH) return;
  const k = S.eventsPerKind.get(e.kind) ?? 0;
  if (k >= MAX_EVENTS_PER_KIND) return;
  S.eventsPerKind.set(e.kind, k + 1);
  const at = Number(e.at);
  S.events.push({
    at: new Date(Number.isFinite(at) && Math.abs(at - Date.now()) < 3_600_000 ? at : Date.now()),
    kind: clipDim(e.kind, 40),
    path: e.path ? clipDim(e.path, 200) : null,
    detail: e.detail ? clipDim(e.detail, 300) : null,
    source: e.source ? clipDim(e.source, 32) : null,
    ua: e.ua ? clipDim(e.ua, 200) : null,
  });
}

function isMissingTable(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return e?.code === "42P01" || /does not exist|undefined_table/i.test(String(e?.message ?? ""));
}

/** Decide whether to flush now; schedule a best-effort tail flush otherwise. */
export async function maybeFlush(): Promise<void> {
  const now = Date.now();
  if (S.tablesMissingUntil > now) return;
  const humanMs = humanFlushSeconds() * 1000;
  const humanDue = S.pendingHuman && now - S.lastFlushAt >= humanMs;
  const edgeDue = S.oldestEdgeAt > 0 && now - S.oldestEdgeAt >= edgeFlushSeconds() * 1000;
  const big = S.counters.size >= MAX_KEYS * 0.8 || S.visitors.size >= 5000;
  if (humanDue || edgeDue || big) {
    await flushNow();
    return;
  }
  if (S.pendingHuman && !S.timer) {
    const wait = Math.max(1000, humanMs - (now - S.lastFlushAt));
    S.timer = setTimeout(() => {
      S.timer = null;
      void flushNow().catch(() => {});
    }, wait);
    (S.timer as { unref?: () => void }).unref?.();
  }
}

export async function flushNow(): Promise<void> {
  if (S.flushing) return S.flushing;
  if (S.counters.size === 0 && S.visitors.size === 0 && S.events.length === 0) return;
  // Swap buffers first so new events keep accumulating during the write.
  const counters = S.counters;
  const visitors = S.visitors;
  const events = S.events;
  S.counters = new Map();
  S.visitors = new Map();
  S.events = [];
  S.eventsPerKind = new Map();
  S.pendingHuman = false;
  S.oldestEdgeAt = 0;
  S.lastFlushAt = Date.now();

  // Count the flush itself so the dashboard can show how often we write to Neon.
  const hour = hourOf(Date.now());
  const sysKey = `${hour.getTime()}|sys|flush|`;
  const sys = counters.get(sysKey);
  if (sys) sys.n += 1;
  else counters.set(sysKey, { hour, metric: "sys", d1: "flush", d2: "", n: 1, total: 0 });

  S.flushing = (async () => {
    if (demoMode()) {
      console.info(`[analytics demo] would flush ${counters.size} counters, ${visitors.size} visitors, ${events.length} events`);
      return;
    }
    try {
      const { sql } = await import("./db");
      const rows = [...counters.values()];
      await sql`
        insert into tbr_traffic_hourly ${sql(rows, "hour", "metric", "d1", "d2", "n", "total")}
        on conflict (hour, metric, d1, d2) do update
          set n = tbr_traffic_hourly.n + excluded.n, total = tbr_traffic_hourly.total + excluded.total`;
      const vrows = [...visitors.values()];
      if (vrows.length) {
        await sql`
          insert into tbr_visitor_daily ${sql(vrows, "day", "visitor", "views")}
          on conflict (day, visitor) do update set views = tbr_visitor_daily.views + excluded.views`;
      }
      if (events.length) {
        await sql`insert into tbr_security_events ${sql(events, "at", "kind", "path", "detail", "source", "ua")}`;
      }
      // Occasional retention cleanup, piggybacked on a write we're doing anyway.
      if (Math.random() < 0.01) {
        await sql`delete from tbr_traffic_hourly where hour < now() - interval '400 days'`;
        await sql`delete from tbr_visitor_daily where day < current_date - 120`;
        await sql`delete from tbr_security_events where at < now() - interval '45 days'`;
      }
    } catch (err) {
      if (isMissingTable(err)) {
        S.tablesMissingUntil = Date.now() + MISSING_TABLE_BACKOFF_MS;
        S.counters.clear();
        S.visitors.clear();
        S.events = [];
      } else if (S.counters.size + counters.size < MAX_KEYS) {
        // Transient error: put the counts back for the next attempt.
        for (const [k, c] of counters) {
          if (c.metric === "sys") continue;
          const cur = S.counters.get(k);
          if (cur) {
            cur.n += c.n;
            cur.total += c.total;
          } else S.counters.set(k, c);
        }
        S.pendingHuman = true;
      }
    }
  })().finally(() => {
    S.flushing = null;
  });
  return S.flushing;
}

// ---------------------------------------------------------------------------
// Dashboard query + shaping

export type KV = { key: string; n: number };
export type RawAgg = { metric: string; d1: string; d2: string; n: number; total: number };
export type RawSeries = { t: string; metric: string; n: number };
export type RawEvent = { at: string; kind: string; path: string | null; detail: string | null; source: string | null; ua: string | null };

export type Raw = {
  hours: number;
  since: string;
  bucket: "hour" | "day";
  agg: RawAgg[];
  prev: { metric: string; n: number }[];
  series: RawSeries[];
  visitorDays: { day: string; v: number }[];
  prevVisitors: number;
  events: RawEvent[];
};

export type PageRow = {
  path: string;
  views: number;
  landings: number;
  docs: number;
  avgActiveSec: number | null;
  avgScroll: number | null;
  avgWpm: number | null;
  quickExits: number;
  outbound: number;
};

export type BotRow = { name: string; category: BotCategory; label: string; good: boolean; hits: number; topPaths: KV[] };

export type Dashboard = {
  demo: string | null;
  generatedAt: string;
  flushSeconds: { human: number; edge: number };
  range: { hours: number; since: string; bucket: "hour" | "day" };
  totals: {
    views: number;
    landings: number;
    visitors: number;
    outbound: number;
    engaged: number;
    avgActiveSec: number | null;
    avgScroll: number | null;
    typicalWpm: number | null;
    readers: number;
    quickExits: number;
    humanDocs: number;
    botRequests: number;
    goodBotRequests: number;
    suspiciousRequests: number;
    threats: number;
    flushes: number;
  };
  prev: { views: number; visitors: number; outbound: number; botRequests: number; threats: number };
  series: { t: string; views: number; docs: number; bots: number; threats: number; visitors: number | null }[];
  pages: PageRow[];
  referrers: KV[];
  countries: KV[];
  devices: KV[];
  browsers: KV[];
  os: KV[];
  campaigns: KV[];
  outboundHosts: KV[];
  outboundPages: KV[];
  scrollBuckets: KV[];
  wpmBuckets: KV[];
  bots: BotRow[];
  botCategories: { category: BotCategory; label: string; good: boolean; hits: number }[];
  jsBots: KV[];
  suspicious: KV[];
  security: {
    byKind: { kind: string; label: string; n: number }[];
    topPaths: { path: string; kind: string; n: number }[];
    floodSources: KV[];
    recent: RawEvent[];
  };
  unknowns: {
    docs: number;
    landings: number;
    invisibleEst: number;
    coveragePct: number | null;
    signals: { key: string; label: string; n: number; base: number; explain: string }[];
    networkOrgs: KV[];
  };
};

export const SCROLL_ORDER = ["0-25%", "25-50%", "50-75%", "75-100%"];
export const WPM_ORDER = ["<100 (studying)", "100-250 (reading)", "250-450 (fast reading)", "450-900 (skimming)", "900+ (scanning)"];

function top(m: Map<string, number>, limit: number): KV[] {
  return [...m.entries()]
    .map(([key, n]) => ({ key, n }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit);
}

function addTo(m: Map<string, number>, k: string, n: number) {
  m.set(k, (m.get(k) ?? 0) + n);
  return m;
}

/** Pure shaping step: raw aggregate rows -> dashboard JSON. Used for real and demo data. */
export function buildDashboard(raw: Raw, demo: string | null = null): Dashboard {
  const by = new Map<string, RawAgg[]>();
  for (const r of raw.agg) {
    const list = by.get(r.metric);
    if (list) list.push(r);
    else by.set(r.metric, [r]);
  }
  const rows = (m: string) => by.get(m) ?? [];
  const sum = (m: string) => rows(m).reduce((s, r) => s + r.n, 0);
  const sumTotal = (m: string) => rows(m).reduce((s, r) => s + r.total, 0);
  const mapD1 = (m: string) => {
    const out = new Map<string, number>();
    for (const r of rows(m)) addTo(out, r.d1, r.n);
    return out;
  };

  // Pages
  const pages = new Map<string, PageRow>();
  const page = (p: string) => {
    let row = pages.get(p);
    if (!row) {
      row = { path: p, views: 0, landings: 0, docs: 0, avgActiveSec: null, avgScroll: null, avgWpm: null, quickExits: 0, outbound: 0 };
      pages.set(p, row);
    }
    return row;
  };
  for (const r of rows("view")) page(r.d1).views += r.n;
  for (const r of rows("land")) page(r.d1).landings += r.n;
  for (const r of rows("doc")) page(r.d1).docs += r.n;
  for (const r of rows("quick")) page(r.d1).quickExits += r.n;
  for (const r of rows("out")) page(r.d2 || "(unknown)").outbound += r.n;
  const avgInto = (metric: string, field: "avgActiveSec" | "avgScroll" | "avgWpm", scale: number, digits: number) => {
    const acc = new Map<string, { n: number; t: number }>();
    for (const r of rows(metric)) {
      const a = acc.get(r.d1) ?? { n: 0, t: 0 };
      a.n += r.n;
      a.t += r.total;
      acc.set(r.d1, a);
    }
    const f = 10 ** digits;
    for (const [p, a] of acc) if (a.n > 0) page(p)[field] = Math.round((a.t / a.n) * scale * f) / f;
  };
  avgInto("eng", "avgActiveSec", 1 / 1000, 1);
  avgInto("scroll", "avgScroll", 1, 0);
  avgInto("wpm", "avgWpm", 1, 0);

  // Engagement totals
  const engaged = sum("eng");
  const avgActiveSec = engaged ? Math.round((sumTotal("eng") / engaged / 1000) * 10) / 10 : null;
  const scN = sum("scroll");
  const avgScroll = scN ? Math.round(sumTotal("scroll") / scN) : null;
  const wpmB = mapD1("wpmb");
  const wpmBuckets = WPM_ORDER.map((key) => ({ key, n: wpmB.get(key) ?? 0 }));
  const readers = sum("wpm"); // only likely-human readers under 900 wpm are summed
  const typicalWpm = readers ? Math.round(sumTotal("wpm") / readers) : null;
  const scB = mapD1("scrollb");
  const scrollBuckets = SCROLL_ORDER.map((key) => ({ key, n: scB.get(key) ?? 0 }));

  // Bots
  const botMap = new Map<string, BotRow>();
  for (const r of rows("bot")) {
    const cat = (r.d2 || "unknown_bot") as BotCategory;
    const k = `${r.d1}|${cat}`;
    const row = botMap.get(k) ?? {
      name: r.d1,
      category: cat,
      label: CATEGORY_LABELS[cat] ?? cat,
      good: isKnownGoodCategory(cat),
      hits: 0,
      topPaths: [],
    };
    row.hits += r.n;
    botMap.set(k, row);
  }
  const botPaths = new Map<string, Map<string, number>>();
  for (const r of rows("botpath")) {
    const m = botPaths.get(r.d1) ?? new Map<string, number>();
    addTo(m, r.d2, r.n);
    botPaths.set(r.d1, m);
  }
  const allBots = [...botMap.values()].sort((a, b) => b.hits - a.hits);
  const bots = allBots.slice(0, 60);
  for (const b of bots) b.topPaths = top(botPaths.get(b.name) ?? new Map(), 5);
  const catMap = new Map<BotCategory, number>();
  for (const b of allBots) catMap.set(b.category, (catMap.get(b.category) ?? 0) + b.hits);
  const botCategories = [...catMap.entries()]
    .map(([category, hits]) => ({ category, label: CATEGORY_LABELS[category] ?? category, good: isKnownGoodCategory(category), hits }))
    .sort((a, b) => b.hits - a.hits);
  const botRequests = allBots.reduce((s, b) => s + b.hits, 0);
  const goodBotRequests = botCategories.filter((c) => c.good).reduce((s, c) => s + c.hits, 0);

  // Security
  const byKind = [...mapD1("atk").entries()]
    .map(([kind, n]) => ({ kind, label: ATTACK_LABELS[kind] ?? kind, n }))
    .sort((a, b) => b.n - a.n);
  const threats = byKind.reduce((s, k) => s + k.n, 0);
  const atkPaths = new Map<string, { path: string; kind: string; n: number }>();
  for (const r of rows("atk")) {
    if (!r.d2) continue;
    const k = `${r.d1}|${r.d2}`;
    atkPaths.set(k, { path: r.d2, kind: r.d1, n: (atkPaths.get(k)?.n ?? 0) + r.n });
  }

  // Visitors (daily hash => "visitor-days" for multi-day ranges)
  const visitors =
    raw.hours <= 24 ? (raw.visitorDays[raw.visitorDays.length - 1]?.v ?? 0) : raw.visitorDays.reduce((s, d) => s + d.v, 0);
  const visitorByDay = new Map(raw.visitorDays.map((d) => [d.day, d.v]));

  // Series (fill gaps so the chart has an even time axis)
  const seriesMap = new Map<string, Dashboard["series"][number]>();
  for (const s of raw.series) {
    const row = seriesMap.get(s.t) ?? { t: s.t, views: 0, docs: 0, bots: 0, threats: 0, visitors: null };
    if (s.metric === "view") row.views += s.n;
    else if (s.metric === "doc") row.docs += s.n;
    else if (s.metric === "bot") row.bots += s.n;
    else if (s.metric === "atk") row.threats += s.n;
    seriesMap.set(s.t, row);
  }
  const step = raw.bucket === "hour" ? 3_600_000 : 86_400_000;
  const start = raw.bucket === "hour" ? hourOf(Date.parse(raw.since)).getTime() : Date.parse(raw.since.slice(0, 10));
  const series: Dashboard["series"] = [];
  for (let t = start; t <= Date.now(); t += step) {
    const key = new Date(t).toISOString();
    const r = seriesMap.get(key) ?? { t: key, views: 0, docs: 0, bots: 0, threats: 0, visitors: null };
    if (raw.bucket === "day") r.visitors = visitorByDay.get(key.slice(0, 10)) ?? 0;
    series.push(r);
  }

  // Unknowns
  const docs = sum("doc");
  const landings = sum("land");
  const views = sum("view");
  const sig = mapD1("sig");
  const refMap = mapD1("ref");
  const directViews = refMap.get("") ?? 0;
  const signals = [
    {
      key: "tz_mismatch",
      label: "Location mismatch (likely VPN / proxy / relay)",
      n: sig.get("tz_mismatch") ?? 0,
      base: sig.get("tz_checked") ?? 0,
      explain:
        "The browser's clock time zone is 2+ hours away from the time zone of the network it came from. Travelers and some privacy relays also trigger this. Only checked when the host provides network time zone.",
    },
    {
      key: "adblock_bait",
      label: "Content blocker seen (lower bound)",
      n: sig.get("adblock_bait") ?? 0,
      base: sig.get("bait_checked") ?? 0,
      explain:
        "A harmless invisible 'ad-looking' box got hidden by the browser. Blockers that also block our beacon can't report at all; they show up in the gap above instead.",
    },
    {
      key: "gpc",
      label: "Global Privacy Control on",
      n: sig.get("gpc") ?? 0,
      base: views,
      explain: "Browser sends the GPC 'do not sell or share' signal (Brave, DuckDuckGo, privacy extensions, Firefox setting).",
    },
    { key: "dnt", label: "Do Not Track on", n: sig.get("dnt") ?? 0, base: views, explain: "Older browser privacy setting." },
    {
      key: "cookies_off",
      label: "Cookies disabled",
      n: sig.get("cookies_off") ?? 0,
      base: views,
      explain: "We don't use analytics cookies, so this hides no one from us; it shows how many visitors block them.",
    },
    {
      key: "webdriver",
      label: "Automated browser that ran our script",
      n: sig.get("webdriver") ?? 0,
      base: views + (sig.get("webdriver") ?? 0),
      explain: "navigator.webdriver was true: a robot driving a real browser. Excluded from human counts.",
    },
    {
      key: "direct",
      label: "No referrer (direct, apps, privacy settings)",
      n: directViews,
      base: landings,
      explain: "Bookmarks, typed URLs, links in apps, email or PDFs, and browsers that strip referrers all look the same.",
    },
  ];

  const prevOf = (m: string) => raw.prev.find((p) => p.metric === m)?.n ?? 0;
  const utm = new Map<string, number>();
  for (const r of rows("utm")) addTo(utm, r.d1 + (r.d2 ? ` / ${r.d2}` : ""), r.n);
  const outPages = new Map<string, number>();
  for (const r of rows("out")) addTo(outPages, r.d2 || "(unknown)", r.n);
  const refs = new Map<string, number>();
  for (const [k, n] of refMap) addTo(refs, k || "(direct / none)", n);

  return {
    demo,
    generatedAt: new Date().toISOString(),
    flushSeconds: { human: humanFlushSeconds(), edge: edgeFlushSeconds() },
    range: { hours: raw.hours, since: raw.since, bucket: raw.bucket },
    totals: {
      views,
      landings,
      visitors,
      outbound: sum("out"),
      engaged,
      avgActiveSec,
      avgScroll,
      typicalWpm,
      readers,
      quickExits: sum("quick"),
      humanDocs: docs,
      botRequests,
      goodBotRequests,
      suspiciousRequests: sum("sus"),
      threats,
      flushes: rows("sys").filter((r) => r.d1 === "flush").reduce((s, r) => s + r.n, 0),
    },
    prev: {
      views: prevOf("view"),
      visitors: raw.prevVisitors,
      outbound: prevOf("out"),
      botRequests: prevOf("bot"),
      threats: prevOf("atk"),
    },
    series,
    pages: [...pages.values()]
      .filter((p) => p.views + p.docs > 0)
      .sort((a, b) => b.views - a.views || b.docs - a.docs)
      .slice(0, 40),
    referrers: top(refs, 15),
    countries: top(mapD1("country"), 20),
    devices: top(mapD1("device"), 5),
    browsers: top(mapD1("browser"), 8),
    os: top(mapD1("os"), 8),
    campaigns: top(utm, 12),
    outboundHosts: top(mapD1("out"), 15),
    outboundPages: top(outPages, 12),
    scrollBuckets,
    wpmBuckets,
    bots,
    botCategories,
    jsBots: top(mapD1("jsbot"), 10),
    suspicious: top(mapD1("sus"), 10),
    security: {
      byKind,
      topPaths: [...atkPaths.values()].sort((a, b) => b.n - a.n).slice(0, 20),
      floodSources: top(mapD1("flood"), 10),
      recent: raw.events,
    },
    unknowns: {
      docs,
      landings,
      invisibleEst: Math.max(0, docs - landings),
      coveragePct: docs > 0 ? Math.min(100, Math.round((landings / docs) * 100)) : null,
      signals,
      networkOrgs: top(mapD1("net"), 12),
    },
  };
}

export class TablesMissingError extends Error {
  constructor() {
    super("Analytics tables have not been created yet.");
  }
}

export function isTablesMissing(err: unknown): boolean {
  return err instanceof TablesMissingError || isMissingTable(err);
}

export async function getTrafficDashboard(hours: number): Promise<Dashboard> {
  const h = Math.max(1, Math.min(24 * 400, Math.round(hours)));
  const sinceMs = Date.now() - h * 3_600_000;
  const since = hourOf(sinceMs);
  const prevSince = hourOf(sinceMs - h * 3_600_000);
  const bucket: "hour" | "day" = h <= 48 ? "hour" : "day";
  const sinceDay = since.toISOString().slice(0, 10);
  const prevDay = prevSince.toISOString().slice(0, 10);

  const mode = demoMode();
  if (mode === "missing") throw new TablesMissingError();
  if (mode) {
    const { demoRaw } = await import("./analyticsDemo");
    return buildDashboard(demoRaw({ hours: h, since, prevSince, bucket, empty: mode === "empty" }), mode);
  }

  const { sql } = await import("./db");
  try {
    const [agg, prev, series, visitorDays, prevV, events] = await Promise.all([
      sql`select metric, d1, d2, sum(n)::float8 n, sum(total)::float8 total
          from tbr_traffic_hourly where hour >= ${since} group by metric, d1, d2`,
      sql`select metric, sum(n)::float8 n from tbr_traffic_hourly
          where hour >= ${prevSince} and hour < ${since} and metric in ('view','out','bot','atk')
          group by metric`,
      sql`select to_char(date_trunc(${bucket}, hour at time zone 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS".000Z"') t,
                 metric, sum(n)::float8 n
          from tbr_traffic_hourly where hour >= ${since} and metric in ('view','doc','bot','atk')
          group by 1, 2`,
      sql`select to_char(day, 'YYYY-MM-DD') "day", count(*)::int v from tbr_visitor_daily
          where day >= ${sinceDay}::date group by day order by day`,
      sql`select count(*)::int v from tbr_visitor_daily where day >= ${prevDay}::date and day < ${sinceDay}::date`,
      sql`select at, kind, path, detail, source, ua from tbr_security_events
          where at >= ${since} order by at desc limit 60`,
    ]);
    return buildDashboard({
      hours: h,
      since: since.toISOString(),
      bucket,
      agg: agg as unknown as RawAgg[],
      prev: prev as unknown as { metric: string; n: number }[],
      series: series as unknown as RawSeries[],
      visitorDays: visitorDays as unknown as { day: string; v: number }[],
      prevVisitors: (prevV[0] as { v?: number } | undefined)?.v ?? 0,
      events: (events as unknown as (RawEvent & { at: Date | string })[]).map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
    });
  } catch (err) {
    if (isMissingTable(err)) throw new TablesMissingError();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Executive summary (since the owner's last visit). Runs only when the admin
// dashboard is opened; the logic is in lib/execSummary.ts.

const VISIT_KEY = "admin_analytics_visit";
let demoVisit: AdminVisit | null | undefined;

async function readVisit(): Promise<AdminVisit | null> {
  if (demoMode()) return (demoVisit ??= { start: Date.now() - 3.2 * 86_400_000, last: Date.now() - 3 * 86_400_000, prev: null });
  const { sql } = await import("./db");
  const rows = await sql`select value from app_settings where key = ${VISIT_KEY} limit 1`;
  return normalizeVisit(rows[0]?.value);
}

/** Called once the dashboard has been on screen for 5 seconds, and again on leaving it. */
export async function saveAdminVisit(): Promise<void> {
  const next = recordVisit(await readVisit(), Date.now());
  if (demoMode()) {
    demoVisit = next;
    return;
  }
  const { sql } = await import("./db");
  await sql`
    insert into app_settings (key, value, updated_at) values (${VISIT_KEY}, ${sql.json(next)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}

export async function getExecSummary(): Promise<ExecSummary> {
  const mode = demoMode();
  if (mode === "missing") throw new TablesMissingError();
  const now = Date.now();
  const lastSeen = baselineFor(await readVisit(), now);
  const win = summaryWindow(lastSeen, now);
  if (mode) {
    const { demoSummaryRows } = await import("./analyticsDemo");
    const rows = mode === "empty" ? [] : demoSummaryRows((win.until - win.since) / 86_400_000);
    return buildExecSummary({ win, lastSeen, rows, firstHour: mode === "empty" ? null : 0 });
  }
  const { sql } = await import("./db");
  try {
    const [rows, first] = await Promise.all([
      sql`select case when hour >= ${new Date(win.since)} then 'now' else 'prev' end w,
                 metric, d1, case when metric = 'bot' then d2 else '' end d2, sum(n)::float8 n
          from tbr_traffic_hourly
          where metric in ('view','land','doc','ref','bot','out','atk')
            and ((hour >= ${new Date(win.since)} and hour < ${new Date(win.until)})
              or (hour >= ${new Date(win.prevSince)} and hour < ${new Date(win.prevUntil)}))
          group by 1, 2, 3, 4`,
      sql`select min(hour) h from tbr_traffic_hourly`,
    ]);
    const h = first[0]?.h;
    return buildExecSummary({ win, lastSeen, rows: rows as unknown as SummaryRow[], firstHour: h ? new Date(h).getTime() : null });
  } catch (err) {
    if (isMissingTable(err)) throw new TablesMissingError();
    throw err;
  }
}
