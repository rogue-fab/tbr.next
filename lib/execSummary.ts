// lib/execSummary.ts
//
// "Executive summary" for the admin traffic dashboard: plain sentences about what
// changed since the owner last looked. Pure logic, no I/O and no AI call, so every
// sentence is traceable to a count. (Queries live in lib/analytics.ts.)
//
// Honesty rules:
//  - A change is only called a change when it is bigger than normal random wobble
//    for counts that size. Otherwise it is "flat" or "too few to call".
//  - The comparison period is the same length and the same hours of the day,
//    shifted back by whole days, so a morning is never compared with a night.
//  - No comparison is made with time before recording started.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const VISIT_GAP_MS = 30 * 60_000; // away this long = a new visit
export const MAX_WINDOW_DAYS = 90;
export const FIRST_VISIT_DAYS = 7;

/** Stored in app_settings. `prev` is when the visit before the current one ended. */
export type AdminVisit = { start: number; last: number; prev: number | null };

export function normalizeVisit(v: unknown): AdminVisit | null {
  const o = v as Partial<AdminVisit> | null;
  if (!o || !Number.isFinite(o.start) || !Number.isFinite(o.last)) return null;
  return { start: Number(o.start), last: Number(o.last), prev: Number.isFinite(o.prev as number) && o.prev !== null ? Number(o.prev) : null };
}

/** When the owner last looked BEFORE this visit. A refresh mid-visit doesn't reset it. */
export function baselineFor(v: AdminVisit | null, now: number): number | null {
  if (!v) return null;
  return now - v.last > VISIT_GAP_MS ? v.last : v.prev;
}

export function recordVisit(v: AdminVisit | null, now: number): AdminVisit {
  if (!v) return { start: now, last: now, prev: null };
  if (now - v.last > VISIT_GAP_MS) return { start: now, last: now, prev: v.last };
  return { ...v, last: Math.max(v.last, now) };
}

export type SummaryWindow = { since: number; until: number; prevSince: number; prevUntil: number; capped: boolean; firstVisit: boolean };

const floorHour = (ms: number) => Math.floor(ms / HOUR) * HOUR;

/** Whole hours only: counters are hourly, and the current hour is still filling. */
export function summaryWindow(baseline: number | null, now: number): SummaryWindow {
  const firstVisit = baseline == null;
  const wanted = baseline ?? now - FIRST_VISIT_DAYS * DAY;
  const oldest = now - MAX_WINDOW_DAYS * DAY;
  const capped = wanted < oldest;
  const until = floorHour(now);
  const since = Math.min(until, floorHour(Math.max(wanted, oldest)));
  const shift = Math.max(1, Math.ceil((until - since) / DAY)) * DAY;
  return { since, until, prevSince: since - shift, prevUntil: until - shift, capped, firstVisit };
}

export type SummaryRow = { w: "now" | "prev"; metric: string; d1: string; d2: string; n: number };
export type Tone = "good" | "bad" | "warn" | "flat" | "info";
export type SummaryItem = { tone: Tone; title: string; detail: string };
export type ExecSummary = {
  lastSeen: string | null;
  firstVisit: boolean;
  window: { since: string; until: string; capped: boolean };
  /** Plain description of the comparison, or null when there is nothing earlier to compare. */
  compared: string | null;
  headline: string;
  items: SummaryItem[];
};

const SEARCH_REF = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com|startpage\.com|qwant\.com|yandex\.[a-z]+)$/i;
const AI_REF = /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com|you\.com|chat\.mistral\.ai|meta\.ai)$/i;
// Fetchers that act when a person asks an AI something right now (vs bulk crawlers).
const AI_LIVE = /^(ChatGPT-User|Perplexity-User|Claude-User|MistralAI-User)/i;

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

type Move = { dir: "up" | "down" | "flat" | "few" | "none"; text: string };

/** Compare two counts without reading meaning into noise. */
export function move(now: number, prev: number, hasPrev: boolean): Move {
  if (!hasPrev) return { dir: "none", text: "" };
  if (now + prev < 20) return { dir: "few", text: `${num(prev)} before; too few to call a trend` };
  const noise = 2 * Math.sqrt(now + prev);
  const change = prev > 0 ? (now - prev) / prev : Infinity;
  if (Math.abs(now - prev) <= noise || Math.abs(change) < 0.1) return { dir: "flat", text: `about the same as the ${num(prev)} before` };
  const dir = now > prev ? "up" : "down";
  if (prev === 0) return { dir, text: "up from zero" };
  const size = change >= 2 ? `${(now / prev).toFixed(1)}x as many` : `${dir} ${Math.round(Math.abs(change) * 100)}%`;
  return { dir, text: `${size}, from ${num(prev)}` };
}

export function spanText(ms: number): string {
  const h = Math.round(ms / HOUR);
  if (h < 48) return plural(h, "hour");
  return plural(Math.round(ms / DAY), "day");
}

export function buildExecSummary(o: { win: SummaryWindow; lastSeen: number | null; rows: SummaryRow[]; firstHour: number | null }): ExecSummary {
  const { win, rows } = o;
  const span = win.until - win.since;
  const hasPrev = o.firstHour != null && o.firstHour <= win.prevSince;
  const total = (w: "now" | "prev", metric: string, keep: (r: SummaryRow) => boolean = () => true) =>
    rows.reduce((s, r) => (r.w === w && r.metric === metric && keep(r) ? s + r.n : s), 0);
  const both = (metric: string, keep?: (r: SummaryRow) => boolean) => {
    const now = total("now", metric, keep);
    const prev = total("prev", metric, keep);
    return { now, prev, m: move(now, prev, hasPrev) };
  };
  const base = {
    lastSeen: o.lastSeen == null ? null : new Date(o.lastSeen).toISOString(),
    firstVisit: win.firstVisit,
    window: { since: new Date(win.since).toISOString(), until: new Date(win.until).toISOString(), capped: win.capped },
  };
  if (span < HOUR) {
    return { ...base, compared: null, headline: "You were just here. The summary needs at least one full clock hour of new data.", items: [] };
  }
  if (!rows.some((r) => r.w === "now")) {
    return { ...base, compared: null, headline: "Nothing has been recorded since your last visit.", items: [] };
  }

  const items: SummaryItem[] = [];
  const withMove = (m: Move) => (m.text ? ` (${m.text})` : "");
  const word = { up: "up", down: "down", flat: "flat", few: "quiet", none: "" } as const;
  const tone = (m: Move): Tone => (m.dir === "up" ? "good" : m.dir === "down" ? "bad" : m.dir === "none" ? "info" : "flat");
  const titled = (name: string, m: Move) => (word[m.dir] ? `${name}: ${word[m.dir]}` : name);

  // 1. Humans
  const views = both("view");
  const land = both("land");
  items.push({
    tone: tone(views.m),
    title: titled("Human traffic", views.m),
    detail: `${plural(views.now, "page view")}${withMove(views.m)}, from ${plural(land.now, "arrival")} at the site.`,
  });

  // 2. Search visitors
  const search = both("ref", (r) => SEARCH_REF.test(r.d1) && !AI_REF.test(r.d1));
  if (search.now + search.prev > 0) {
    items.push({
      tone: tone(search.m),
      title: titled("Visitors from search engines", search.m),
      detail: `${plural(search.now, "arrival")} from Google, Bing and similar${withMove(search.m)}. That is ${land.now ? Math.round((search.now / land.now) * 100) : 0}% of arrivals.`,
    });
  }

  // 3. AI: people sent by AI, live lookups, bulk crawling
  const aiRef = both("ref", (r) => AI_REF.test(r.d1));
  const aiLive = both("bot", (r) => r.d2 === "ai" && AI_LIVE.test(r.d1));
  const aiCrawl = both("bot", (r) => r.d2 === "ai" && !AI_LIVE.test(r.d1));
  if (aiRef.now + aiRef.prev + aiLive.now + aiLive.prev > 0) {
    const lead = aiLive.now + aiLive.prev > aiRef.now + aiRef.prev ? aiLive : aiRef;
    items.push({
      tone: tone(lead.m),
      title: titled("AI search", lead.m),
      detail: `AI assistants looked up your pages for someone ${plural(aiLive.now, "time")}${withMove(aiLive.m)}, and sent you ${plural(aiRef.now, "visitor")}${withMove(aiRef.m)}.`,
    });
  }
  if (aiCrawl.m.dir === "up" || aiCrawl.m.dir === "down") {
    items.push({ tone: "info", title: titled("AI crawlers", aiCrawl.m), detail: `${plural(aiCrawl.now, "request")} from bots collecting pages for AI models${withMove(aiCrawl.m)}. Not people.` });
  }
  const searchBot = both("bot", (r) => r.d2 === "search");
  if (searchBot.m.dir === "up" || searchBot.m.dir === "down") {
    items.push({
      tone: searchBot.m.dir === "down" ? "warn" : "good",
      title: titled("Search engine crawling", searchBot.m),
      detail: `${plural(searchBot.now, "request")}${withMove(searchBot.m)}. ${searchBot.m.dir === "up" ? "They are re-reading the site more often." : "They are checking the site less often."}`,
    });
  }

  // 4. Clicks to makers
  const out = both("out");
  if (out.now + out.prev > 0) {
    const rf = total("now", "out", (r) => /(^|\.)roguefab\.com$/i.test(r.d1));
    items.push({
      tone: tone(out.m),
      title: titled("Clicks to makers", out.m),
      detail: `${plural(out.now, "click")}${withMove(out.m)}; ${num(rf)} went to roguefab.com.`,
    });
  }

  // 5. Biggest page mover (needs a real, not random, move)
  if (hasPrev) {
    const paths = new Set(rows.filter((r) => r.metric === "view").map((r) => r.d1));
    let best: { path: string; now: number; prev: number; m: Move } | null = null;
    for (const path of paths) {
      const p = both("view", (r) => r.d1 === path);
      if ((p.m.dir === "up" || p.m.dir === "down") && (!best || Math.abs(p.now - p.prev) > Math.abs(best.now - best.prev))) best = { path, ...p };
    }
    if (best) items.push({ tone: tone(best.m), title: `Biggest page change: ${best.path === "/" ? "homepage" : best.path}`, detail: `${plural(best.now, "view")}${withMove(best.m)}.` });
  }

  // 6. Security. Routine probing is background noise; name what isn't.
  const atk = both("atk");
  const kind = (k: string) => total("now", "atk", (r) => r.d1 === k);
  const logins = kind("admin_login_fail");
  const floods = kind("flood");
  const notable: string[] = [];
  if (logins) notable.push(`${plural(logins, "failed admin login")} (ignore if that was you)`);
  if (floods) notable.push(plural(floods, "request flood"));
  const probes = `${plural(atk.now, "probe or attack attempt", "probes and attack attempts")}${withMove(atk.m)}`;
  items.push({
    tone: logins >= 5 || floods ? "bad" : logins || atk.m.dir === "up" ? "warn" : "good",
    title: notable.length ? "Security: worth a look" : atk.m.dir === "up" ? "Security: more probing than usual" : "Security: nothing unusual",
    detail: `${probes}.${notable.length ? ` Includes ${notable.join(" and ")}.` : ""}`,
  });

  // 7. Blind spot
  const docs = total("now", "doc");
  if (docs >= 50 && land.now / docs < 0.6) {
    items.push({ tone: "warn", title: "Large blind spot", detail: `Only ${Math.round((land.now / docs) * 100)}% of human-looking page loads reported back. The rest are blockers, quick exits or disguised bots.` });
  }

  const say = (label: string, m: Move) =>
    m.dir === "up" ? `${label} up` : m.dir === "down" ? `${label} down` : m.dir === "flat" ? `${label} flat` : null;
  const bits = [say("human traffic", views.m), say("search visitors", search.m), say("AI lookups", aiLive.m), say("clicks to makers", out.m)].filter(Boolean) as string[];
  const sec = notable.length ? "security needs a look" : atk.m.dir === "up" ? "probing is up" : "nothing unusual in security";
  const lead = bits.length ? `${bits.join(", ")}; ${sec}` : `${plural(views.now, "human page view")}; ${sec}`;
  return {
    ...base,
    compared: hasPrev ? `the same hours, ${plural(Math.round((win.since - win.prevSince) / DAY), "day")} earlier` : null,
    headline: `${lead.charAt(0).toUpperCase()}${lead.slice(1)}.`,
    items,
  };
}
