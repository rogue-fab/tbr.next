// lib/analyticsDemo.ts
//
// LOCAL TESTING ONLY. Seeded fake data for the admin traffic dashboard, used
// when ANALYTICS_DEMO is set (1 = seeded, "empty" = no data). Never touches the
// database. Output goes through the same buildDashboard() as real data.

import type { Raw, RawAgg, RawEvent, RawSeries } from "./analytics";
import { SCROLL_ORDER, WPM_ORDER } from "./analytics";
import type { SummaryRow } from "./execSummary";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PAGES: [string, number, number][] = [
  // path, weight, words
  ["/", 30, 600],
  ["/reviews/rogue-fabrication-m625", 12, 2400],
  ["/reviews/swag-offroad-rev3", 10, 2100],
  ["/reviews/jd2-model-32", 9, 2300],
  ["/compare", 8, 900],
  ["/guide", 7, 3200],
  ["/reviews/baileigh-rdb-050", 5, 1900],
  ["/scoring", 4, 1500],
  ["/reviews/pro-tools-105hd", 4, 2000],
  ["/about", 2, 700],
  ["/finder", 2, 400],
];

export function demoRaw(o: { hours: number; since: Date; prevSince: Date; bucket: "hour" | "day"; empty: boolean }): Raw {
  const base: Raw = {
    hours: o.hours,
    since: o.since.toISOString(),
    bucket: o.bucket,
    agg: [],
    prev: [],
    series: [],
    visitorDays: [],
    prevVisitors: 0,
    events: [],
  };
  if (o.empty) return base;

  const r = rng(20261221 + o.hours);
  const days = o.hours / 24;
  const humanPerDay = 180;
  const agg: RawAgg[] = [];
  const add = (metric: string, d1: string, d2: string, n: number, total = 0) => {
    const v = Math.round(n);
    if (v > 0) agg.push({ metric, d1, d2, n: v, total });
  };
  const wsum = PAGES.reduce((s, p) => s + p[1], 0);
  const totalViews = humanPerDay * 1.7 * days;

  for (const [path, w, words] of PAGES) {
    const views = (totalViews * w) / wsum * (0.85 + r() * 0.3);
    const landings = views * (0.45 + r() * 0.2);
    const docs = landings / (0.72 + r() * 0.12); // ~ 72-84% beacon coverage
    const engaged = views * 0.8;
    const activeSec = Math.min(400, words / (200 + r() * 60)) * 60 * (0.35 + r() * 0.3);
    const scroll = 35 + r() * 45;
    const readers = engaged * 0.35;
    const wpm = 180 + r() * 120;
    add("view", path, "", views);
    add("land", path, "", landings);
    add("doc", path, "", docs);
    add("eng", path, "", engaged, engaged * activeSec * 1000);
    add("scroll", path, "", engaged, engaged * scroll);
    add("wpm", path, "", readers, readers * wpm);
    add("quick", path, "", views * (0.15 + r() * 0.2));
  }
  const V = totalViews;
  const share = (metric: string, items: [string, number][], scale = V, d2 = "") => {
    const t = items.reduce((s, i) => s + i[1], 0);
    for (const [k, w] of items) add(metric, k, d2, (scale * w) / t);
  };
  share("ref", [["", 42], ["www.google.com", 30], ["www.bing.com", 5], ["duckduckgo.com", 4], ["www.reddit.com", 6], ["www.youtube.com", 4], ["chatgpt.com", 3], ["forum.pirate4x4.com", 3], ["www.facebook.com", 2], ["perplexity.ai", 1]]);
  share("country", [["US", 70], ["CA", 9], ["AU", 5], ["GB", 4], ["NZ", 2], ["DE", 2], ["MX", 1], ["", 1]]);
  share("device", [["mobile", 58], ["desktop", 38], ["tablet", 4]]);
  share("browser", [["Chrome", 46], ["Safari", 34], ["Edge", 7], ["Firefox", 5], ["Samsung Internet", 6], ["Other", 2]]);
  share("os", [["iOS", 33], ["Android", 26], ["Windows", 27], ["macOS", 11], ["Linux", 2], ["ChromeOS", 1]]);
  add("utm", "youtube", "m625-review", V * 0.03);
  add("utm", "newsletter", "dec-2026", V * 0.015);
  add("utm", "facebook", "", V * 0.01);
  const outs: [string, string, number][] = [
    ["roguefab.com", "/reviews/rogue-fabrication-m625", 0.05],
    ["swagoffroad.com", "/reviews/swag-offroad-rev3", 0.045],
    ["jd2.com", "/reviews/jd2-model-32", 0.04],
    ["www.baileigh.com", "/reviews/baileigh-rdb-050", 0.02],
    ["www.harborfreight.com", "/reviews/pro-tools-105hd", 0.015],
    ["roguefab.com", "/compare", 0.02],
    ["swagoffroad.com", "/compare", 0.015],
  ];
  for (const [host, from, s] of outs) add("out", host, from, V * s);
  const engagedAll = V * 0.8;
  share("scrollb", SCROLL_ORDER.map((k, i) => [k, [30, 24, 18, 28][i]] as [string, number]), engagedAll);
  share("wpmb", WPM_ORDER.map((k, i) => [k, [8, 46, 26, 14, 6][i]] as [string, number]), engagedAll * 0.4);
  add("sig", "tz_checked", "", V);
  add("sig", "tz_mismatch", "", V * 0.06);
  add("sig", "bait_checked", "", engagedAll);
  add("sig", "adblock_bait", "", engagedAll * 0.22);
  add("sig", "gpc", "", V * 0.05);
  add("sig", "dnt", "", V * 0.09);
  add("sig", "cookies_off", "", V * 0.01);
  add("sig", "webdriver", "", V * 0.004);
  add("jsbot", "Googlebot", "", 25 * days);
  add("jsbot", "Bingbot", "", 4 * days);

  const bots: [string, string, number, string[]][] = [
    ["Googlebot", "search", 260, ["/", "/reviews/jd2-model-32", "/sitemap.xml", "/robots.txt"]],
    ["Bingbot", "search", 140, ["/", "/compare", "/robots.txt"]],
    ["GPTBot (OpenAI)", "ai", 90, ["/guide", "/reviews/swag-offroad-rev3"]],
    ["ClaudeBot (Anthropic)", "ai", 55, ["/guide", "/scoring"]],
    ["PerplexityBot", "ai", 30, ["/compare"]],
    ["Meta AI crawler", "ai", 40, ["/"]],
    ["AhrefsBot", "seo", 120, ["/", "/reviews/rogue-fabrication-m625"]],
    ["SemrushBot", "seo", 70, ["/"]],
    ["Facebook preview", "social", 12, ["/reviews/rogue-fabrication-m625"]],
    ["UptimeRobot", "monitor", 288, ["/"]],
    ["Python script", "script", 35, ["/api/tube-benders", "/compare"]],
    ["curl", "script", 14, ["/"]],
    ["HeadlessChrome", "headless", 22, ["/compare", "/"]],
    ["Internet-wide scanner", "scanner", 18, ["/", "/.env"]],
    ["Unidentified bot", "unknown_bot", 25, ["/"]],
    ["(no user-agent)", "empty_ua", 16, ["/", "/wp-login.php"]],
  ];
  for (const [name, cat, perDay, paths] of bots) {
    const hits = perDay * days * (0.8 + r() * 0.4);
    add("bot", name, cat, hits);
    paths.forEach((p, i) => add("botpath", name, p, (hits * (paths.length - i)) / ((paths.length * (paths.length + 1)) / 2)));
  }
  add("sus", "stale_ua", "", 20 * days);
  add("sus", "claims_major_bot_outside_us", "", 3 * days);
  add("sus", "non_mozilla", "", 6 * days);

  const atks: [string, string, number][] = [
    ["probe_wordpress", "/wp-login.php", 22],
    ["probe_wordpress", "/wp-admin/setup-config.php", 9],
    ["probe_xmlrpc", "/xmlrpc.php", 8],
    ["probe_secrets", "/.env", 14],
    ["probe_secrets", "/.aws/credentials", 3],
    ["probe_vcs", "/.git/config", 6],
    ["probe_script_ext", "/admin.php", 7],
    ["probe_infra", "/cgi-bin/luci", 3],
    ["sqli", "/compare", 1.2],
    ["xss", "/reviews", 0.6],
    ["traversal", "/api/tube-benders", 0.4],
    ["admin_probe", "/api/admin/products", 1.5],
    ["admin_login_fail", "/api/admin/auth", 0.5],
    ["bad_beacon", "/api/track", 0.8],
  ];
  for (const [k, p, perDay] of atks) add("atk", k, p, perDay * days * (0.6 + r() * 0.8));
  add("atk", "flood", "", 2 * days);
  add("flood", "a91f03c2e5d1b7f4", "", 900);
  add("flood", "0c33e8a1d6b2f9e7", "", 340);
  add("sys", "flush", "", Math.max(1, 70 * days));

  // Series
  const series: RawSeries[] = [];
  const step = o.bucket === "hour" ? 3_600_000 : 86_400_000;
  const start = o.bucket === "hour" ? o.since.getTime() : Date.parse(o.since.toISOString().slice(0, 10));
  const sr = rng(7 + o.hours);
  for (let t = start; t <= Date.now(); t += step) {
    const key = new Date(t).toISOString();
    const hourUtc = new Date(t).getUTCHours();
    // US-centric day curve (peaks ~ 01:00-03:00 UTC = evening US)
    const diurnal = o.bucket === "hour" ? 0.35 + 0.65 * Math.max(0, Math.sin(((hourUtc - 12 + 24) % 24) / 24 * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5) : 1;
    const scale = o.bucket === "hour" ? 1 / 24 : 1;
    const weekday = new Date(t).getUTCDay();
    const wk = o.bucket === "day" ? (weekday === 0 || weekday === 6 ? 1.2 : 1) : 1;
    const views = humanPerDay * 1.7 * scale * diurnal * wk * (0.7 + sr() * 0.6) * 1.4;
    series.push({ t: key, metric: "view", n: Math.round(views) });
    series.push({ t: key, metric: "doc", n: Math.round(views * 0.62) });
    series.push({ t: key, metric: "bot", n: Math.round(1250 * scale * (0.7 + sr() * 0.6)) });
    const spike = sr() > 0.93 ? 6 : 1;
    series.push({ t: key, metric: "atk", n: Math.round(85 * scale * (0.5 + sr()) * spike) });
  }

  const visitorDays: { day: string; v: number }[] = [];
  for (let t = Date.parse(o.since.toISOString().slice(0, 10)); t <= Date.now(); t += 86_400_000) {
    visitorDays.push({ day: new Date(t).toISOString().slice(0, 10), v: Math.round(humanPerDay * (0.8 + sr() * 0.4)) });
  }

  const evKinds: [string, string, string | null, string][] = [
    ["probe_wordpress", "/wp-login.php", null, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/78.0.3904.108"],
    ["probe_secrets", "/.env", null, "Mozilla/5.0 (l9explore/1.2.2)"],
    ["sqli", "/compare", "ids=1' OR '1'='1", "sqlmap/1.7.2#stable (https://sqlmap.org)"],
    ["xss", "/reviews", "q=<script>alert(1)</script>", "Mozilla/5.0 (X11; Linux x86_64)"],
    ["flood", "/", "312 requests in 60s from one source", "python-requests/2.31.0"],
    ["admin_login_fail", "/api/admin/auth", "wrong token", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"],
    ["probe_vcs", "/.git/config", null, "Go-http-client/1.1"],
    ["fake_bot", "/", "claims Googlebot from RU", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
    ["bad_beacon", "/api/track", "invalid payload", "curl/8.4.0"],
  ];
  const events: RawEvent[] = [];
  for (let i = 0; i < 24; i++) {
    const [kind, path, detail, ua] = evKinds[Math.floor(sr() * evKinds.length)];
    events.push({
      at: new Date(Date.now() - Math.floor(sr() * o.hours * 3_600_000)).toISOString(),
      kind,
      path,
      detail,
      source: Math.floor(sr() * 0xffffffff).toString(16).padStart(8, "0") + "c0ffee11",
      ua,
    });
  }
  events.sort((a, b) => b.at.localeCompare(a.at));

  return {
    ...base,
    agg,
    prev: [
      { metric: "view", n: Math.round(V * 0.88) },
      { metric: "out", n: Math.round(V * 0.17) },
      { metric: "bot", n: Math.round(1250 * days * 1.1) },
      { metric: "atk", n: Math.round(85 * days * 0.7) },
    ],
    series,
    visitorDays,
    prevVisitors: Math.round(humanPerDay * days * 0.9),
    events,
  };
}

/** Fake rows for the executive summary: search and AI lookups up, people flat. */
export function demoSummaryRows(days: number): SummaryRow[] {
  const spec: [string, string, string, number, number][] = [
    // metric, d1, d2, per day now, per day before
    ["view", "/", "", 100, 98], ["view", "/compare", "", 30, 31], ["view", "/reviews/roguefab-m625", "", 62, 36], ["view", "/guide", "", 40, 58],
    ["land", "/", "", 120, 118], ["doc", "/", "", 158, 155],
    ["ref", "www.google.com", "", 52, 36], ["ref", "www.bing.com", "", 8, 7], ["ref", "", "", 50, 66], ["ref", "chatgpt.com", "", 6, 5], ["ref", "perplexity.ai", "", 2, 2],
    ["bot", "ChatGPT-User (OpenAI)", "ai", 44, 17], ["bot", "GPTBot (OpenAI)", "ai", 90, 88], ["bot", "Googlebot", "search", 260, 252],
    ["out", "roguefab.com", "", 21, 20], ["out", "swagoffroad.com", "", 19, 20],
    ["atk", "probe_wordpress", "", 31, 30], ["atk", "probe_secrets", "", 17, 18], ["atk", "admin_login_fail", "", 0.7, 0],
  ];
  return spec.flatMap(([metric, d1, d2, a, b]) => [
    { w: "now" as const, metric, d1, d2, n: Math.round(a * days) },
    { w: "prev" as const, metric, d1, d2, n: Math.round(b * days) },
  ]);
}
