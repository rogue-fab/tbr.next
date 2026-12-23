"use client";

// Hand-rolled SVG charts for the admin traffic dashboard (no chart library).
// Colors come from CSS variables defined in AnalyticsTab (light + dark steps of
// a colorblind-validated palette). Text always uses text inks, never series color.

import { useEffect, useMemo, useRef, useState } from "react";

export const fmt = (n: number | null | undefined, digits = 0): string => {
  if (n == null || !Number.isFinite(n)) return "–";
  if (Math.abs(n) >= 10_000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return n.toLocaleString(undefined, { maximumFractionDigits: digits });
};

export function pct(n: number, base: number): string {
  if (!base) return "–";
  const p = (n / base) * 100;
  return `${p < 1 && p > 0 ? p.toFixed(1) : Math.round(p)}%`;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

const tLabel = (iso: string, bucket: "hour" | "day") => {
  const d = new Date(iso);
  return bucket === "hour"
    ? d.toLocaleTimeString(undefined, { hour: "numeric" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

// ---------------------------------------------------------------------------

export type SeriesDef = { key: string; label: string; color: string; kind: "area" | "line" | "bar"; dashed?: boolean };

/** Time chart with one y-axis, hover crosshair and tooltip. */
export function TimeChart({
  rows,
  defs,
  bucket,
  height = 220,
  width = 900,
}: {
  rows: Record<string, number | string | null>[];
  defs: SeriesDef[];
  bucket: "hour" | "day";
  height?: number;
  width?: number;
}) {
  // Draw at the real on-screen width so labels stay readable on a phone.
  const boxRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(width);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0) setW(Math.round(e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = height;
  const pad = { l: 44, r: 12, t: 12, b: 26 };
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const n = rows.length;
  const max = useMemo(() => {
    let m = 0;
    for (const r of rows) for (const d of defs) m = Math.max(m, Number(r[d.key] ?? 0));
    return niceMax(m);
  }, [rows, defs]);
  if (n === 0) return <div ref={boxRef}><Empty /></div>;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const hasBars = defs.some((d) => d.kind === "bar");
  const xAt = (i: number) => pad.l + (hasBars ? ((i + 0.5) / n) * iw : n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const yAt = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.max(1, Math.ceil(n / (W < 600 ? 5 : 8)));
  const barW = Math.max(2, (iw / n) * (defs.filter((d) => d.kind === "bar").length > 1 ? 0.4 : 0.7));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const f = (x - pad.l) / iw;
    const i = hasBars ? Math.floor(f * n) : Math.round(f * (n - 1));
    setHover(i >= 0 && i < n ? i : null);
  };

  return (
    <div ref={boxRef} className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label={`Chart of ${defs.map((d) => d.label).join(", ")}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={yAt(t)} y2={yAt(t)} className="stroke-gray-200 dark:stroke-gray-700" strokeWidth={1} strokeDasharray={i === 0 ? undefined : "2 4"} />
            <text x={pad.l - 6} y={yAt(t) + 4} textAnchor="end" className="fill-gray-500 dark:fill-gray-400" fontSize={11}>
              {fmt(t)}
            </text>
          </g>
        ))}
        {rows.map((r, i) =>
          i % labelEvery === 0 ? (
            <text key={i} x={xAt(i)} y={H - 6} textAnchor={!hasBars && n > 1 && i === n - 1 ? "end" : "middle"} className="fill-gray-500 dark:fill-gray-400" fontSize={11}>
              {tLabel(String(r.t), bucket)}
            </text>
          ) : null,
        )}
        {defs.map((d, di) => {
          if (d.kind === "bar") {
            const bars = defs.filter((x) => x.kind === "bar");
            const bi = bars.indexOf(d);
            const off = bars.length > 1 ? (bi - (bars.length - 1) / 2) * (barW + 2) : 0;
            return (
              <g key={d.key}>
                {rows.map((r, i) => {
                  const v = Number(r[d.key] ?? 0);
                  const y = yAt(v);
                  const h = Math.max(0, pad.t + ih - y);
                  if (h <= 0) return null;
                  const rr = Math.min(4, barW / 2, h);
                  const x = xAt(i) + off - barW / 2;
                  // rounded top only, anchored to baseline
                  return (
                    <path
                      key={i}
                      d={`M${x},${pad.t + ih} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + barW - rr} Q${x + barW},${y} ${x + barW},${y + rr} V${pad.t + ih} Z`}
                      fill={d.color}
                      opacity={hover == null || hover === i ? 1 : 0.55}
                    />
                  );
                })}
              </g>
            );
          }
          const pts = rows.map((r, i) => `${xAt(i)},${yAt(Number(r[d.key] ?? 0))}`);
          const line = `M${pts.join(" L")}`;
          return (
            <g key={d.key}>
              {d.kind === "area" && (
                <path d={`${line} L${xAt(n - 1)},${pad.t + ih} L${xAt(0)},${pad.t + ih} Z`} fill={d.color} opacity={0.16 + 0.04 * di} />
              )}
              <path d={line} fill="none" stroke={d.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={d.dashed ? "5 4" : undefined} />
            </g>
          );
        })}
        {hover != null && (
          <g pointerEvents="none">
            <line x1={xAt(hover)} x2={xAt(hover)} y1={pad.t} y2={pad.t + ih} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1} />
            {defs
              .filter((d) => d.kind !== "bar")
              .map((d) => (
                <circle key={d.key} cx={xAt(hover)} cy={yAt(Number(rows[hover][d.key] ?? 0))} r={4.5} fill={d.color} className="stroke-white dark:stroke-gray-900" strokeWidth={2} />
              ))}
          </g>
        )}
      </svg>
      {hover != null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-lg border border-gray-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-gray-700 dark:bg-gray-900/95"
          style={{ left: `${Math.min(80, Math.max(0, (xAt(hover) / W) * 100 - 8))}%` }}
        >
          <div className="mb-1 font-semibold text-gray-900 dark:text-gray-100">
            {new Date(String(rows[hover].t)).toLocaleString(undefined, bucket === "hour" ? { weekday: "short", hour: "numeric" } : { weekday: "short", month: "short", day: "numeric" })}
          </div>
          {defs.map((d) => (
            <div key={d.key} className="flex items-center justify-between gap-3 text-gray-700 dark:text-gray-300">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: d.color }} />
                {d.label}
              </span>
              <span className="font-mono">{rows[hover][d.key] == null ? "–" : fmt(Number(rows[hover][d.key]))}</span>
            </div>
          ))}
        </div>
      )}
      {defs.length > 1 && <Legend items={defs.map((d) => ({ label: d.label, color: d.color, dashed: d.dashed }))} />}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden="true">
            <line x1="0" x2="16" y1="4" y2="4" stroke={it.color} strokeWidth={it.dashed ? 2 : 6} strokeDasharray={it.dashed ? "4 3" : undefined} strokeLinecap="round" />
          </svg>
          {it.label}
        </span>
      ))}
    </div>
  );
}

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const W = 120;
  const H = 28;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 2 - (v / max) * (H - 4)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M${pts.join(" L")} L${W},${H} L0,${H} Z`} fill={color} opacity={0.15} />
      <path d={`M${pts.join(" L")}`} fill="none" stroke={color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** Horizontal ranked bars (single hue = magnitude). */
export function RankBars({
  rows,
  color = "var(--s1)",
  limit = 10,
  format,
  empty = "No data yet.",
}: {
  rows: { key: string; n: number; sub?: string }[];
  color?: string;
  limit?: number;
  format?: (n: number) => string;
  empty?: string;
}) {
  const shown = rows.slice(0, limit);
  const max = Math.max(1, ...shown.map((r) => r.n));
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (!shown.length) return <Empty text={empty} />;
  return (
    <ul className="space-y-1.5">
      {shown.map((r) => (
        <li key={r.key} className="group" title={`${r.key}: ${r.n.toLocaleString()} (${pct(r.n, total)})`}>
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate text-gray-800 dark:text-gray-200">{r.key || "(none)"}</span>
            <span className="shrink-0 font-mono text-gray-600 dark:text-gray-400">
              {format ? format(r.n) : fmt(r.n)} <span className="text-gray-400 dark:text-gray-500">{pct(r.n, total)}</span>
            </span>
          </div>
          {r.sub && <div className="truncate text-[11px] text-gray-500 dark:text-gray-500">{r.sub}</div>}
          <div className="mt-0.5 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800">
            <div className="h-1.5 rounded-full transition-all group-hover:brightness-110" style={{ width: `${Math.max(2, (r.n / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One horizontal composition bar with a legend (parts of a whole). */
export function SegBar({ parts }: { parts: { label: string; n: number; color: string; note?: string }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) return <Empty />;
  return (
    <div>
      <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-md">
        {parts
          .filter((p) => p.n > 0)
          .map((p) => (
            <div key={p.label} className="h-full first:rounded-l-md last:rounded-r-md" style={{ width: `${(p.n / total) * 100}%`, background: p.color, minWidth: 3 }} title={`${p.label}: ${p.n.toLocaleString()} (${pct(p.n, total)})`} />
          ))}
      </div>
      <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {parts.map((p) => (
          <div key={p.label} className="flex items-start gap-2 text-xs">
            <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
            <div className="min-w-0">
              <div className="text-gray-800 dark:text-gray-200">
                {p.label} <span className="font-mono text-gray-500 dark:text-gray-400">{fmt(p.n)} · {pct(p.n, total)}</span>
              </div>
              {p.note && <div className="text-[11px] text-gray-500 dark:text-gray-500">{p.note}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Vertical histogram with labels under each bar. */
export function Histogram({ rows, color = "var(--s1)" }: { rows: { key: string; n: number }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (!total) return <Empty />;
  return (
    <div className="flex h-40 items-end gap-2">
      {rows.map((r) => (
        <div key={r.key} className="flex h-full min-w-0 flex-1 flex-col items-center" title={`${r.key}: ${r.n.toLocaleString()}`}>
          <div className="flex w-full flex-1 flex-col items-center justify-end">
            <div className="mb-1 font-mono text-[11px] text-gray-600 dark:text-gray-400">{pct(r.n, total)}</div>
            <div className="w-full rounded-t" style={{ height: `${Math.max(2, (r.n / max) * 80)}%`, background: color }} />
          </div>
          <div className="mt-1 h-8 shrink-0 text-center text-[10px] leading-tight text-gray-500 dark:text-gray-400">{r.key}</div>
        </div>
      ))}
    </div>
  );
}

/** Radial gauge for a single percentage. */
export function Gauge({ value, color, label }: { value: number | null; color: string; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90" role="img" aria-label={`${label}: ${value == null ? "unknown" : `${v}%`}`}>
        <circle cx="50" cy="50" r={r} fill="none" className="stroke-gray-100 dark:stroke-gray-800" strokeWidth="10" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
      </svg>
      <div className="-mt-[74px] mb-[38px] text-2xl font-bold text-gray-900 dark:text-gray-100">{value == null ? "–" : `${v}%`}</div>
      <div className="text-xs text-gray-500 dark:text-gray-400">{label}</div>
    </div>
  );
}

export function Empty({ text = "No data yet." }: { text?: string }) {
  return <p className="py-6 text-center text-xs text-gray-400 dark:text-gray-500">{text}</p>;
}
