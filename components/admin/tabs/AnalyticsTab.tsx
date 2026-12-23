"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Dashboard } from "../../../lib/analytics";
import { ExecSummaryCard, useExecSummary } from "../analytics/ExecSummaryCard";
import { Empty, fmt, Gauge, Histogram, pct, RankBars, SegBar, Sparkline, TimeChart } from "../analytics/charts";

// Admin traffic + security dashboard. All data comes from /api/admin/analytics
// (first-party, cookie-free counters). Nothing here ships to public pages.

type Range = "24h" | "7d" | "30d" | "90d";
type Section = "overview" | "audience" | "engagement" | "bots" | "security" | "unknowns";

// Colorblind-validated categorical slots (light / dark steps) + status red.
const PALETTE_CSS = `
.tbr-dash{--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--crit:#dc3c3d;--good:#0aac23}
.dark .tbr-dash{--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--crit:#dc3c3d;--good:#0aac23}
`;

const SECTIONS: { id: Section; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "audience", label: "Audience" },
  { id: "engagement", label: "Engagement" },
  { id: "bots", label: "Bots" },
  { id: "security", label: "Security" },
  { id: "unknowns", label: "Unknowns" },
];

const card = "rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900";
const h3 = "text-sm font-semibold text-gray-900 dark:text-gray-100";
const sub = "mt-0.5 text-xs text-gray-500 dark:text-gray-400";

function Card({ title, note, children, className = "" }: { title?: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`${card} ${className}`}>
      {title && <h3 className={h3}>{title}</h3>}
      {note && <p className={sub}>{note}</p>}
      <div className={title || note ? "mt-3" : ""}>{children}</div>
    </section>
  );
}

function Delta({ now, prev, invert }: { now: number; prev: number; invert?: boolean }) {
  if (!prev && !now) return null;
  if (!prev) return <span className="text-[11px] text-gray-400">new</span>;
  const d = ((now - prev) / prev) * 100;
  const up = d >= 0;
  const good = invert ? !up : up;
  return (
    <span className={`text-[11px] font-medium ${Math.abs(d) < 1 ? "text-gray-400" : good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
      {up ? "▲" : "▼"} {Math.abs(d).toFixed(Math.abs(d) < 10 ? 1 : 0)}%
    </span>
  );
}

function Stat({
  label,
  value,
  hint,
  spark,
  color = "var(--s1)",
  now,
  prev,
  invert,
}: {
  label: string;
  value: string;
  hint?: string;
  spark?: number[];
  color?: string;
  now?: number;
  prev?: number;
  invert?: boolean;
}) {
  return (
    <div className={`${card} flex flex-col justify-between`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</div>
        {now != null && prev != null && <Delta now={now} prev={prev} invert={invert} />}
      </div>
      <div className="mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-50">{value}</div>
      {hint && <div className="text-[11px] text-gray-500 dark:text-gray-500">{hint}</div>}
      {spark && spark.length > 1 && (
        <div className="mt-2">
          <Sparkline values={spark} color={color} />
        </div>
      )}
    </div>
  );
}

function Badge({ tone, children }: { tone: "good" | "warn" | "bad" | "neutral"; children: React.ReactNode }) {
  const cls = {
    good: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800",
    warn: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800",
    bad: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-800",
    neutral: "bg-gray-50 text-gray-700 ring-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${cls}`}>{children}</span>;
}

function Method({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-3 text-xs text-gray-500 dark:text-gray-400">
      <summary className="cursor-pointer select-none font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200">How this is measured</summary>
      <div className="mt-1 space-y-1 leading-relaxed">{children}</div>
    </details>
  );
}

const secs = (s: number | null) => (s == null ? "–" : s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`);

// ---------------------------------------------------------------------------

export function AnalyticsTab() {
  const [range, setRange] = useState<Range>("7d");
  const [section, setSection] = useState<Section>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [setupSql, setSetupSql] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [data, setData] = useState<Dashboard | null>(null);

  // Kept here (not in Overview) so switching sections or ranges doesn't reload it.
  const exec = useExecSummary(data != null);

  const load = useCallback(async (r: Range) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/analytics?range=${r}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setError(json?.error || `Failed to load analytics (${res.status}).`);
        setSetupSql(json?.setupSql || null);
        setData(null);
        return;
      }
      setSetupSql(null);
      setData(json.data as Dashboard);
    } catch {
      setError("Failed to load analytics (network error).");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  return (
    <div className="tbr-dash overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 shadow dark:border-gray-800 dark:bg-gray-950">
      <style>{PALETTE_CSS}</style>
      {/* Header */}
      <div className="relative overflow-hidden border-b border-gray-200 bg-gradient-to-br from-white via-white to-blue-50 px-6 py-5 dark:border-gray-800 dark:from-gray-900 dark:via-gray-900 dark:to-blue-950/40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-50">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              Traffic &amp; Security
              {data?.demo && <Badge tone="warn">demo data ({data.demo})</Badge>}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              First-party and cookie-free. No IP addresses are stored; visitors are an anonymous hash that resets daily.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 dark:border-gray-700 dark:bg-gray-900" role="group" aria-label="Time range">
              {(["24h", "7d", "30d", "90d"] as Range[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    range === r ? "bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900" : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => load(range)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {loading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </div>
        {data && (
          <nav className="-mb-5 mt-4 flex gap-1 overflow-x-auto" aria-label="Dashboard sections">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`whitespace-nowrap rounded-t-lg border-b-2 px-3 pb-2 pt-1 text-xs font-semibold transition ${
                  section === s.id
                    ? "border-blue-600 text-gray-900 dark:border-blue-400 dark:text-gray-50"
                    : "border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {s.label}
                {s.id === "security" && data.totals.threats > 0 && (
                  <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 text-[10px] text-rose-700 dark:bg-rose-900 dark:text-rose-200">{fmt(data.totals.threats)}</span>
                )}
              </button>
            ))}
          </nav>
        )}
      </div>

      <div className="p-4 sm:p-6">
        {loading && !data && !error ? (
          <SkeletonGrid />
        ) : error ? (
          <ErrorPanel error={error} setupSql={setupSql} copied={copied} onCopy={() => setupSql && navigator.clipboard?.writeText(setupSql).then(() => setCopied(true))} onRetry={() => load(range)} />
        ) : data ? (
          <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {data.totals.views + data.totals.botRequests + data.totals.threats + data.totals.humanDocs === 0 && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
                <div className="font-semibold">No traffic recorded in this range yet.</div>
                <div className="mt-1 text-xs">
                  Counts are batched to keep database use low: human visits show up within about {Math.round(data.flushSeconds.human / 60) || 1} minute(s), bot and
                  security counts within about {Math.round(data.flushSeconds.edge / 60)} minutes.
                </div>
              </div>
            )}
            {section === "overview" && (
              <div className="space-y-4">
                <ExecSummaryCard summary={exec.summary} failed={exec.failed} />
                <Overview d={data} />
              </div>
            )}
            {section === "audience" && <Audience d={data} />}
            {section === "engagement" && <Engagement d={data} />}
            {section === "bots" && <Bots d={data} />}
            {section === "security" && <Security d={data} />}
            {section === "unknowns" && <Unknowns d={data} />}
            <Footer d={data} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid animate-pulse grid-cols-2 gap-3 md:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-24 rounded-xl bg-gray-200/70 dark:bg-gray-800" />
      ))}
      <div className="col-span-2 h-56 rounded-xl bg-gray-200/70 md:col-span-4 dark:bg-gray-800" />
    </div>
  );
}

function ErrorPanel({ error, setupSql, copied, onCopy, onRetry }: { error: string; setupSql: string | null; copied: boolean; onCopy: () => void; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="font-semibold">{error}</div>
      {setupSql && (
        <div className="mt-3 text-xs">
          <p className="leading-relaxed">
            One-time setup: open the Neon console, go to <b>SQL Editor</b>, pick the <b>owner</b> role (the site&apos;s own <code>robot_app</code> role can&apos;t
            create tables), paste the SQL below and press Run. Recording starts within about an hour (or right away after the next deploy). It creates three small
            tables and changes nothing else.
          </p>
          <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-amber-300 bg-white p-3 font-mono text-[11px] leading-relaxed text-gray-800 dark:border-amber-800 dark:bg-gray-950 dark:text-gray-200">
            {setupSql}
          </pre>
          <button
            type="button"
            onClick={onCopy}
            className="mt-2 mr-2 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-gray-900 dark:text-amber-200"
          >
            {copied ? "Copied ✓" : "Copy SQL"}
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-gray-900 dark:text-amber-200"
      >
        Retry
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Overview({ d }: { d: Dashboard }) {
  const t = d.totals;
  const s = d.series;
  const isDay = d.range.bucket === "day";
  const coverage = d.unknowns.coveragePct;
  const badBots = t.botRequests - t.goodBotRequests;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Human page views" value={fmt(t.views)} now={t.views} prev={d.prev.views} spark={s.map((r) => r.views)} hint="browsers that ran our script" />
        <Stat
          label={d.range.hours <= 24 ? "Visitors today (UTC)" : "Visitor-days"}
          value={fmt(t.visitors)}
          now={d.range.hours <= 24 ? undefined : t.visitors}
          prev={d.range.hours <= 24 ? undefined : d.prev.visitors}
          spark={isDay ? s.map((r) => r.visitors ?? 0) : undefined}
          color="var(--s2)"
          hint="anonymous, counted once per day"
        />
        <Stat label="Avg. engaged time" value={secs(t.avgActiveSec)} hint={`visible tab, idle gaps capped · ${fmt(t.engaged)} visits`} />
        <Stat label="Typical reading speed" value={t.typicalWpm ? `${t.typicalWpm} wpm` : "–"} hint={`likely-human readers · ${fmt(t.readers)} measured`} color="var(--s3)" />
        <Stat label="Clicks to makers" value={fmt(t.outbound)} now={t.outbound} prev={d.prev.outbound} hint={`${pct(t.outbound, t.views)} of views`} />
        <Stat label="Bot requests" value={fmt(t.botRequests)} now={t.botRequests} prev={d.prev.botRequests} invert spark={s.map((r) => r.bots)} color="var(--s2)" hint={`${pct(t.goodBotRequests, t.botRequests)} known crawlers`} />
        <Stat label="Security events" value={fmt(t.threats)} now={t.threats} prev={d.prev.threats} invert spark={s.map((r) => r.threats)} color="var(--crit)" hint="probes, injections, floods" />
        <Stat label="Beacon coverage" value={coverage == null ? "–" : `${coverage}%`} hint={`~${fmt(d.unknowns.invisibleEst)} page loads we couldn't see`} color="var(--s3)" />
      </div>

      <Card title="Human traffic" note={`Per ${d.range.bucket}. Solid area: page views confirmed by our script. Dashed: human-looking page loads counted at the edge (includes visitors whose blockers hide them from us).`}>
        <TimeChart
          rows={s}
          bucket={d.range.bucket}
          defs={[
            { key: "views", label: "Page views (confirmed)", color: "var(--s1)", kind: "area" },
            { key: "docs", label: "Page loads seen at edge", color: "var(--s3)", kind: "line", dashed: true },
            ...(isDay ? [{ key: "visitors", label: "Visitors", color: "var(--s2)", kind: "line" as const }] : []),
          ]}
        />
        <details className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          <summary className="cursor-pointer select-none">Data table</summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="text-gray-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">{d.range.bucket}</th>
                  <th className="pr-3 font-medium">views</th>
                  <th className="pr-3 font-medium">edge loads</th>
                  <th className="pr-3 font-medium">visitors</th>
                  <th className="pr-3 font-medium">bots</th>
                  <th className="font-medium">threats</th>
                </tr>
              </thead>
              <tbody className="text-gray-700 dark:text-gray-300">
                {s.map((r) => (
                  <tr key={r.t} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="py-0.5 pr-3">{isDay ? r.t.slice(0, 10) : r.t.slice(0, 13).replace("T", " ") + "h"}</td>
                    <td className="pr-3">{r.views}</td>
                    <td className="pr-3">{r.docs}</td>
                    <td className="pr-3">{r.visitors ?? "–"}</td>
                    <td className="pr-3">{r.bots}</td>
                    <td>{r.threats}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      <Card title="Who is knocking" note="Every page request in this range, sorted by what we can tell about it.">
        <SegBar
          parts={[
            { label: "Humans (confirmed)", n: d.unknowns.landings, color: "var(--s1)", note: "page loads whose script reported back" },
            { label: "Unconfirmed human-looking", n: d.unknowns.invisibleEst, color: "var(--s3)", note: "blockers, no-JS, quick bounces, disguised bots" },
            { label: "Known crawlers", n: t.goodBotRequests, color: "var(--s2)", note: "search, AI, SEO, previews, monitors" },
            { label: "Other bots & scripts", n: badBots, color: "var(--s4)", note: "scrapers, headless, unidentified" },
            { label: "Security events", n: t.threats, color: "var(--crit)", note: "probes and attack strings" },
          ]}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Bots per period">
          <TimeChart rows={s} bucket={d.range.bucket} height={170} width={460} defs={[{ key: "bots", label: "Bot requests", color: "var(--s2)", kind: "bar" }]} />
        </Card>
        <Card title="Security events per period">
          <TimeChart rows={s} bucket={d.range.bucket} height={170} width={460} defs={[{ key: "threats", label: "Security events", color: "var(--crit)", kind: "bar" }]} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Top pages">
          <RankBars rows={d.pages.map((p) => ({ key: p.path, n: p.views }))} limit={8} />
        </Card>
        <Card title="Where visitors came from">
          <RankBars rows={d.referrers} limit={8} color="var(--s2)" />
        </Card>
        <Card title="Top crawlers">
          <RankBars rows={d.bots.map((b) => ({ key: b.name, n: b.hits, sub: b.label }))} limit={6} color="var(--s2)" />
        </Card>
      </div>
    </div>
  );
}

function Audience({ d }: { d: Dashboard }) {
  return (
    <div className="space-y-4">
      <Card title="Pages" note="Views = script-confirmed. Edge loads = human-looking page requests seen by the server edge. Coverage = landings ÷ edge loads.">
        <PagesTable d={d} />
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Referrers" note="Counted on landings only. Host name only, never the full URL.">
          <RankBars rows={d.referrers} limit={12} />
        </Card>
        <Card title="Countries" note="From the hosting edge's location header, not stored IPs.">
          <RankBars rows={d.countries.map((c) => ({ key: c.key ? `${flag(c.key)} ${c.key}` : "(unknown)", n: c.n }))} limit={12} />
        </Card>
        <Card title="Campaigns (utm_source / utm_campaign)">
          <RankBars rows={d.campaigns} limit={10} color="var(--s2)" empty="No tagged campaign links yet. Add ?utm_source=youtube&utm_campaign=… to links you share." />
        </Card>
        <Card title="Devices">
          <SegBar parts={d.devices.map((x, i) => ({ label: x.key || "(unknown)", n: x.n, color: ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"][i] ?? "var(--s4)" }))} />
        </Card>
        <Card title="Browsers">
          <RankBars rows={d.browsers} limit={8} />
        </Card>
        <Card title="Operating systems">
          <RankBars rows={d.os} limit={8} />
        </Card>
        <Card title="Clicks out to (site)" note="Visitors leaving to a maker or store.">
          <RankBars rows={d.outboundHosts} limit={12} color="var(--s3)" />
        </Card>
        <Card title="Clicks out from (page)">
          <RankBars rows={d.outboundPages} limit={12} color="var(--s3)" />
        </Card>
      </div>
    </div>
  );
}

function flag(cc: string): string {
  if (!/^[A-Z]{2}$/.test(cc)) return "";
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function PagesTable({ d, sortBy = "views" }: { d: Dashboard; sortBy?: "views" | "time" }) {
  const rows = useMemo(
    () => [...d.pages].sort((a, b) => (sortBy === "time" ? (b.avgActiveSec ?? 0) - (a.avgActiveSec ?? 0) : b.views - a.views)),
    [d.pages, sortBy],
  );
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-xs">
        <thead className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
          <tr className="border-b border-gray-200 dark:border-gray-800">
            <th className="py-2 pr-3 font-medium">Page</th>
            <th className="px-2 text-right font-medium">Views</th>
            <th className="px-2 text-right font-medium">Landings</th>
            <th className="px-2 text-right font-medium">Edge loads</th>
            <th className="px-2 text-right font-medium">Coverage</th>
            <th className="px-2 text-right font-medium">Avg time</th>
            <th className="px-2 text-right font-medium">Avg scroll</th>
            <th className="px-2 text-right font-medium">Reading</th>
            <th className="px-2 text-right font-medium">Quick exits</th>
            <th className="pl-2 text-right font-medium">Clicks out</th>
          </tr>
        </thead>
        <tbody className="text-gray-800 dark:text-gray-200">
          {rows.map((p) => (
            <tr key={p.path} className="border-b border-gray-100 hover:bg-gray-50 dark:border-gray-800/70 dark:hover:bg-gray-800/40">
              <td className="max-w-[280px] truncate py-1.5 pr-3 font-mono text-[11px]" title={p.path}>
                {p.path}
              </td>
              <td className="px-2 text-right font-mono">{fmt(p.views)}</td>
              <td className="px-2 text-right font-mono">{fmt(p.landings)}</td>
              <td className="px-2 text-right font-mono">{fmt(p.docs)}</td>
              <td className="px-2 text-right font-mono">{p.docs ? pct(Math.min(p.landings, p.docs), p.docs) : "–"}</td>
              <td className="px-2 text-right font-mono">{secs(p.avgActiveSec)}</td>
              <td className="px-2 text-right">
                {p.avgScroll == null ? (
                  "–"
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-1.5 w-12 rounded-full bg-gray-100 dark:bg-gray-800">
                      <span className="block h-1.5 rounded-full" style={{ width: `${p.avgScroll}%`, background: "var(--s1)" }} />
                    </span>
                    <span className="font-mono">{p.avgScroll}%</span>
                  </span>
                )}
              </td>
              <td className="px-2 text-right font-mono">{p.avgWpm ? `${p.avgWpm} wpm` : "–"}</td>
              <td className="px-2 text-right font-mono">{p.views ? pct(p.quickExits, p.views) : "–"}</td>
              <td className="pl-2 text-right font-mono">{fmt(p.outbound)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Engagement({ d }: { d: Dashboard }) {
  const t = d.totals;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Avg. engaged time" value={secs(t.avgActiveSec)} hint="per page view" />
        <Stat label="Avg. scroll depth" value={t.avgScroll == null ? "–" : `${t.avgScroll}%`} hint="how far down the page" />
        <Stat label="Typical reading speed" value={t.typicalWpm ? `${t.typicalWpm} wpm` : "–"} hint="adults read ~200-300 wpm" color="var(--s3)" />
        <Stat label="Quick exits" value={pct(t.quickExits, t.engaged)} hint="left within 10 seconds" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="How far people scroll" note="Share of page views by deepest point reached.">
          <Histogram rows={d.scrollBuckets} />
        </Card>
        <Card title="Reading speed (likely humans)" note="Words actually scrolled past ÷ active minutes.">
          <Histogram rows={d.wpmBuckets} color="var(--s3)" />
        </Card>
      </div>
      <Card title="Most engaging pages" note="Sorted by average engaged time.">
        <PagesTable d={d} sortBy="time" />
        <Method>
          <p>
            <b>Engaged time</b> counts only while the tab is visible. Gaps longer than 60 seconds without any scroll, tap, key or mouse movement count as 60
            seconds, so a tab left open overnight doesn&apos;t inflate the average.
          </p>
          <p>
            <b>Reading speed</b> is measured only when a visit looks human: at least 10 seconds active, at least two interactions, a page with 150+ words, and a
            browser not flagged as automated. Words are counted from the page&apos;s main content, scaled by how far the visitor scrolled. Speeds over 900 wpm are
            treated as scanning (or a bot) and left out of the typical speed.
          </p>
          <p>The engagement report is sent when the visitor hides or leaves the page. Some mobile browsers drop it, so these are a sample, not every visit.</p>
        </Method>
      </Card>
    </div>
  );
}

function Bots({ d }: { d: Dashboard }) {
  const good = d.botCategories.filter((c) => c.good);
  const other = d.botCategories.filter((c) => !c.good);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Bot requests" value={fmt(d.totals.botRequests)} now={d.totals.botRequests} prev={d.prev.botRequests} invert color="var(--s2)" spark={d.series.map((r) => r.bots)} />
        <Stat label="Known crawlers" value={pct(d.totals.goodBotRequests, d.totals.botRequests)} hint="search, AI, SEO, previews, monitors" />
        <Stat label="Suspicious browser claims" value={fmt(d.totals.suspiciousRequests)} hint="outdated or fake user-agents" />
        <Stat label="Bots that ran our script" value={fmt(d.jsBots.reduce((s, b) => s + b.n, 0))} hint="e.g. Google's page renderer" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Known crawlers" note="Identify themselves openly. Generally welcome.">
          <RankBars rows={good.map((c) => ({ key: c.label, n: c.hits }))} color="var(--s2)" />
        </Card>
        <Card title="Unknown, scripted or suspicious" note="Scrapers, headless browsers, scanners and bots without a name.">
          <RankBars rows={other.map((c) => ({ key: c.label, n: c.hits }))} color="var(--s4)" />
        </Card>
      </div>
      <Card title="Every crawler we recognized" note="Names come from the visitor's own user-agent, so they are claims. Fakes of big names coming from outside the US are flagged on the Security tab.">
        {d.bots.length === 0 ? (
          <Empty />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="py-2 pr-3 font-medium">Bot</th>
                  <th className="px-2 font-medium">Type</th>
                  <th className="px-2 text-right font-medium">Requests</th>
                  <th className="pl-3 font-medium">Most-visited pages</th>
                </tr>
              </thead>
              <tbody className="text-gray-800 dark:text-gray-200">
                {d.bots.map((b) => (
                  <tr key={`${b.name}|${b.category}`} className="border-b border-gray-100 align-top dark:border-gray-800/70">
                    <td className="py-1.5 pr-3 font-medium">{b.name}</td>
                    <td className="px-2">
                      <Badge tone={b.good ? "good" : b.category === "scanner" ? "bad" : "warn"}>{b.label}</Badge>
                    </td>
                    <td className="px-2 text-right font-mono">{fmt(b.hits)}</td>
                    <td className="pl-3 font-mono text-[11px] text-gray-600 dark:text-gray-400">
                      {b.topPaths.map((p) => `${p.key} (${fmt(p.n)})`).join(" · ") || "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Bots that executed JavaScript" note="Their views are kept out of human counts.">
          <RankBars rows={d.jsBots} color="var(--s2)" empty="None seen." />
        </Card>
        <Card title="Suspicious browser tells" note="Look like browsers, but something is off.">
          <RankBars
            rows={d.suspicious.map((s) => ({
              key:
                { stale_ua: "Very old Chrome version (common in scrapers)", non_mozilla: "Non-standard browser string", claims_major_bot_outside_us: "Claims Googlebot/Bingbot from outside US" }[s.key] ??
                s.key,
              n: s.n,
            }))}
            color="var(--s4)"
            empty="None seen."
          />
        </Card>
      </div>
      <Method>
        <p>Every page request passes a fast name check at the edge (no database work per request). Counts are batched in memory and saved every few minutes.</p>
        <p>
          A real Googlebot or Bingbot can only be proven with a reverse-DNS lookup, which we skip to keep the site fast. Bots that lie about being a normal browser
          land in &quot;Unconfirmed human-looking&quot; on the Unknowns tab.
        </p>
      </Method>
    </div>
  );
}

function Security({ d }: { d: Dashboard }) {
  const sec = d.security;
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-white p-4 text-xs leading-relaxed text-gray-600 shadow-sm dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
        Every public site gets probed around the clock. Most probes look for software this site doesn&apos;t run (WordPress, PHP, exposed config files) and simply
        get a &quot;not found&quot;. What matters is a sudden jump, repeated failed admin logins, or floods.
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {sec.byKind.slice(0, 8).map((k) => (
          <div key={k.kind} className={card}>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-50">{fmt(k.n)}</div>
            <div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{k.label}</div>
          </div>
        ))}
        {sec.byKind.length === 0 && (
          <div className={`${card} col-span-2 md:col-span-4`}>
            <Empty text="No security events in this range." />
          </div>
        )}
      </div>
      <Card title="Security events over time">
        <TimeChart rows={d.series} bucket={d.range.bucket} height={170} defs={[{ key: "threats", label: "Security events", color: "var(--crit)", kind: "bar" }]} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Most-probed paths">
          <RankBars rows={sec.topPaths.map((p) => ({ key: p.path, n: p.n, sub: d.security.byKind.find((k) => k.kind === p.kind)?.label }))} color="var(--crit)" limit={12} />
        </Card>
        <Card title="Flood sources" note="Anonymous daily IDs (no IPs stored). 120+ requests a minute from one source.">
          <RankBars rows={sec.floodSources.map((f) => ({ key: f.key, n: f.n }))} color="var(--crit)" empty="No floods detected." />
        </Card>
      </div>
      <Card title="Recent examples" note="A small sample is kept for each type (up to 45 days). Source is an anonymous ID that changes daily.">
        {sec.recent.length === 0 ? (
          <Empty text="No examples recorded." />
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="sticky top-0 bg-white text-[11px] uppercase tracking-wide text-gray-500 dark:bg-gray-900 dark:text-gray-400">
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="py-2 pr-3 font-medium">When</th>
                  <th className="px-2 font-medium">Type</th>
                  <th className="px-2 font-medium">Path / detail</th>
                  <th className="px-2 font-medium">Source</th>
                  <th className="pl-2 font-medium">User-agent</th>
                </tr>
              </thead>
              <tbody className="text-gray-800 dark:text-gray-200">
                {sec.recent.map((e, i) => (
                  <tr key={i} className="border-b border-gray-100 align-top dark:border-gray-800/70">
                    <td className="whitespace-nowrap py-1.5 pr-3 text-gray-500">{new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                    <td className="px-2">
                      <Badge tone={e.kind === "admin_login_fail" || e.kind === "flood" || e.kind === "sqli" ? "bad" : "warn"}>{e.kind}</Badge>
                    </td>
                    <td className="max-w-[260px] px-2 font-mono text-[11px]">
                      <div className="truncate" title={e.path ?? ""}>
                        {e.path}
                      </div>
                      {e.detail && (
                        <div className="truncate text-gray-500" title={e.detail}>
                          {e.detail}
                        </div>
                      )}
                    </td>
                    <td className="px-2 font-mono text-[11px] text-gray-500">{e.source?.slice(0, 8) ?? "–"}</td>
                    <td className="max-w-[260px] truncate pl-2 text-[11px] text-gray-500" title={e.ua ?? ""}>
                      {e.ua ?? "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Method>
        <p>
          The edge checks each request&apos;s path and query string against known probe and injection patterns (WordPress, .env, .git, .php, SQL injection, XSS,
          path traversal, log4j-style template strings). Failed admin logins are counted by the login endpoint itself. Floods are counted per edge server, so the
          real rate can be higher than shown.
        </p>
        <p>This dashboard only observes; it doesn&apos;t block anything. Blocking is best done in Vercel&apos;s Firewall.</p>
      </Method>
    </div>
  );
}

function Unknowns({ d }: { d: Dashboard }) {
  const u = d.unknowns;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="How much can we see?" className="lg:col-span-1">
          <div className="flex justify-center py-2">
            <Gauge value={u.coveragePct} color="var(--s3)" label="of human-looking page loads reported back" />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs">
            <div className="rounded-lg bg-gray-50 p-2 dark:bg-gray-800/60">
              <div className="text-lg font-bold text-gray-900 dark:text-gray-50">{fmt(u.docs)}</div>
              <div className="text-gray-500 dark:text-gray-400">page loads at edge</div>
            </div>
            <div className="rounded-lg bg-gray-50 p-2 dark:bg-gray-800/60">
              <div className="text-lg font-bold text-gray-900 dark:text-gray-50">~{fmt(u.invisibleEst)}</div>
              <div className="text-gray-500 dark:text-gray-400">never reported back</div>
            </div>
          </div>
        </Card>
        <Card title="Why some visitors are invisible" className="lg:col-span-2" note="Our estimate of the gap, and what likely causes it.">
          <ul className="space-y-2 text-xs leading-relaxed text-gray-700 dark:text-gray-300">
            <li>
              <b>Ad / tracker blockers</b> (uBlock Origin, Brave, AdGuard, Pi-hole, some VPN apps) often block analytics requests, even first-party ones. Those visitors
              load the page but never report back.
            </li>
            <li>
              <b>JavaScript off or very old browsers</b>, and text-only clients.
            </li>
            <li>
              <b>Bounces before the page finished loading</b> (slow mobile connection, accidental clicks).
            </li>
            <li>
              <b>Bots wearing a normal browser costume</b>: scrapers that copy a real Chrome user-agent but don&apos;t run scripts.
            </li>
          </ul>
          <Method>
            <p>
              The edge counts every request that looks like a person loading a page (a normal browser name, asking for HTML, not a known bot, not a probe). The
              page&apos;s script reports each <i>landing</i> (the first page of a visit). Gap = edge loads − landings. Clicks between pages inside the site don&apos;t
              reload the page, so they are not part of this comparison.
            </p>
            <p>
              Both numbers are batched, so the newest half hour may not match yet. The gap mixes blocked humans with disguised bots; we can&apos;t tell them apart
              without fingerprinting, which we deliberately don&apos;t do.
            </p>
          </Method>
        </Card>
      </div>

      <Card title="Privacy tools and network signals" note="Among visitors whose script did report back. Lower bounds: the most private visitors are in the gap above.">
        <div className="space-y-3">
          {u.signals.map((s) => (
            <div key={s.key}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-gray-800 dark:text-gray-200">{s.label}</span>
                <span className="shrink-0 font-mono text-gray-600 dark:text-gray-400">
                  {s.base ? `${pct(s.n, s.base)} · ${fmt(s.n)} of ${fmt(s.base)}` : "not measured yet"}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800">
                <div className="h-1.5 rounded-full" style={{ width: `${s.base ? Math.max(1, (s.n / s.base) * 100) : 0}%`, background: "var(--s3)" }} />
              </div>
              <div className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-500">{s.explain}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Datacenter / VPN networks" note="Which company owns the visitor's network (ASN).">
        {u.networkOrgs.length ? (
          <RankBars rows={u.networkOrgs} color="var(--s4)" />
        ) : (
          <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
            <b>Not available.</b> Vercel doesn&apos;t send the network owner with each request, and we don&apos;t look up IPs in outside databases. VPN use is estimated
            above with the time-zone check instead. A Vercel log drain or Firewall data could fill this in (see the owner notes).
          </p>
        )}
      </Card>
    </div>
  );
}

function Footer({ d }: { d: Dashboard }) {
  const perDay = d.range.hours >= 24 ? d.totals.flushes / (d.range.hours / 24) : d.totals.flushes;
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-3 text-[11px] text-gray-500 dark:border-gray-800 dark:text-gray-500">
      <span>
        Database writes from analytics: {fmt(d.totals.flushes)} in this range (~{fmt(perDay, 0)}/day). Batching: humans every {d.flushSeconds.human}s, bots &amp;
        security every {Math.round(d.flushSeconds.edge / 60)} min.
      </span>
      <span>Updated {new Date(d.generatedAt).toLocaleTimeString()}</span>
    </div>
  );
}
