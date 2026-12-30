'use client';

import { MANDREL_KITS } from "../lib/mandrelKit";
import type { EarnedLabel } from "../lib/labels";
import { displayImage } from "../lib/productImages";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { TOTAL_POINTS } from "../lib/scoring";
import type { MandrelTier } from "../lib/validators";
import MadeInBadge from "./MadeInBadge";
import { classifyOrigin } from "../lib/originDisplay";
import { Hand, Wind, Zap } from "lucide-react";
import { FIRST_PICK, HERO_CHANGE, HERO_EVENT, canBend, type HeroPick } from "../lib/heroPick";


export type LandingCompareRow = {
  id: string;
  slug: string;
  name: string;
  brand?: string;
  model?: string;
  score: number | null;
  priceMin: number | null;
  priceMax: number | null;
  maxCapacity?: string | null;
  powerType?: string | null;
  country?: string | null;
  mandrel?: string | null;
  /** S-bend tier from the score: full = ≤0.125" straight (3 pts), partial = longer published straight (2 pts). */
  sBend?: { tier: "full" | "partial" | "none"; straight: number | null } | null;
  /** Score if the maker published every documentation-only item (hardware unchanged). */
  docCeiling?: number | null;
  /** Documentation-only items missing today. */
  docMissing?: string[];
  /** Largest bend the maker publishes, in degrees. null = no single number. */
  bendAngle?: number | null;
  /** What it's best at, from lib/labels.ts. */
  labels?: EarnedLabel[];
  /** Optional product image; falls back if missing */
  image?: string | null;
};

type Props = {
  rows: LandingCompareRow[];
  /** Count of fully-complete (active) models — drives the "X models compared" header. */
  modelsCompared?: number;
  /** True while we're still below the active-model threshold (temp/preview mode). */
  previewMode?: boolean;
};

/** Simple USD formatting for price ranges. */
function formatPriceRange(min: number | null, max: number | null): string {
  if (min == null && max == null) return "—";
  const fmt = (v: number | null) =>
    v == null || !Number.isFinite(v)
      ? null
      : `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  const lo = fmt(min);
  const hi = fmt(max);
  if (lo && hi) return `${lo} – ${hi}`;
  return lo ?? hi ?? "—";
}

/** Which power options a model is offered with. A model offered both ways matches both filters. */
function powerOptions(powerType?: string | null): { manual: boolean; hydraulic: boolean } {
  const s = (powerType ?? "").toLowerCase();
  return { manual: s.includes("manual"), hydraulic: /hydraulic|air|electric/.test(s) };
}

/** "manual or hydraulic", for the phone list. */
function powerWords(powerType?: string | null): string {
  const o = powerOptions(powerType);
  return [o.manual && "manual", o.hydraulic && "hydraulic"].filter(Boolean).join(" or ");
}

function formatOd(raw?: string | null): string {
  const n = parseFloat(String(raw ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? `${Number(n.toFixed(3))}"` : "—";
}

/** Attractive, themed power tiles — one lit tile per power option the machine offers. */
function PowerPills({ value }: { value?: string | null }) {
  const s = (value ?? "").toLowerCase();
  const tiles: { key: string; label: string; Icon: typeof Hand; cls: string }[] = [];

  if (s.includes("manual"))
    tiles.push({
      key: "manual",
      label: "Manual",
      Icon: Hand,
      cls: "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200",
    });
  if (s.includes("air"))
    tiles.push({
      key: "air",
      label: "Air / Hyd",
      Icon: Wind,
      cls: "bg-sky-50 dark:bg-sky-950 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300",
    });
  if (s.includes("electric"))
    tiles.push({
      key: "electric",
      label: "Electric / Hyd",
      Icon: Zap,
      cls: "bg-amber-50 dark:bg-amber-950 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300",
    });
  // Generic "hydraulic" with no air/electric qualifier.
  if (tiles.length === 0 && s.includes("hydraulic"))
    tiles.push({
      key: "hyd",
      label: "Hydraulic",
      Icon: Zap,
      cls: "bg-sky-50 dark:bg-sky-950 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300",
    });

  if (tiles.length === 0)
    return <span className="text-gray-400 dark:text-gray-500">—</span>;

  return (
    <div className="flex flex-wrap gap-1">
      {tiles.map(({ key, label, Icon, cls }) => (
        <span
          key={key}
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {label}
        </span>
      ))}
    </div>
  );
}

function normalizeMandrelTier(v?: MandrelTier | string | null): MandrelTier | "unknown" {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return "none";
  if (s === "none" || s === "no" || s === "not available" || s === "n/a") return "none";
  if (s === "economy") return "economy";
  if (s === "bronze") return "bronze";

  // Legacy labels (FTC-safe direction: preserve intent, but never "upgrade" unknowns).
  if (s === "available" || s === "standard") return "bronze";
  if (s.includes("nickel") || s.includes("bronze") || s.includes("brass")) return "bronze";
  if (s.includes("plastic") || s.includes("aluminum") || s.includes("aluminium") || s.includes("steel"))
    return "economy";

  return "unknown";
}

function isMandrelOn(mandrel?: MandrelTier | string | null): boolean {
  const t = normalizeMandrelTier(mandrel);
  return t === "bronze" || t === "economy";
}

function MandrelPill({ value }: { value?: MandrelTier | string | null }) {
  const t = normalizeMandrelTier(value);

  if (t === "bronze") {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border bg-emerald-50 border-emerald-400 text-emerald-700">
        Bronze Mandrel
      </span>
    );
  }

  if (t === "economy") {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border bg-amber-50 border-amber-400 text-amber-800">
        Economy Mandrel
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium border bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400">
      Mandrel Bending Unavailable
    </span>
  );
}

function fmtIn(n: number): string {
  return `${Number(n.toFixed(3))}"`;
}

function SBendPill({ value }: { value?: LandingCompareRow["sBend"] }) {
  if (value?.tier === "full") {
    return (
      <span
        title="True S-bend: 0.125 in or less of straight between opposite bends"
        className="inline-flex flex-col items-start rounded-md px-2.5 py-0.5
                   text-[11px] font-medium border
                   bg-emerald-50 border-emerald-400 text-emerald-700"
      >
        <span>True S-bend</span>
        <span className="font-normal">
          {value.straight != null ? fmtIn(value.straight) : '≤0.125"'} straight between bends
        </span>
      </span>
    );
  }

  if (value?.tier === "partial") {
    return (
      <span
        title="The maker publishes a minimum straight between opposite bends that is longer than our 0.125 in true S-bend limit"
        className="inline-flex flex-col items-start rounded-md px-2.5 py-0.5
                   text-[11px] font-medium border
                   bg-amber-50 border-amber-400 text-amber-800"
      >
        <span>Partial S-bend</span>
        <span className="font-normal">
          needs {value.straight != null ? fmtIn(value.straight) : "—"} straight between bends
        </span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center rounded-md px-2.5 py-0.5
                 text-[11px] font-medium border
                 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400"
    >
      S-bending not documented
    </span>
  );
}

function ScoreCircle({
  score,
  href,
  docCeiling,
  docMissing,
}: {
  score: number | null;
  href: string;
  docCeiling?: number | null;
  docMissing?: string[];
}) {
  const clamped =
    score == null
      ? null
      : Math.max(0, Math.min(TOTAL_POINTS, Math.round(score)));

  // Slightly larger circle than before
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const ratio = clamped == null ? 0 : clamped / TOTAL_POINTS;
  const dash = circumference * ratio;

  // 0–59 = red, 60–79 = yellow, 80–100 = green
  let color = "text-gray-500 dark:text-gray-400"; // no score
  if (clamped != null) {
    if (clamped >= 80) color = "text-green-700 dark:text-green-400";
    else if (clamped >= 60) color = "text-amber-700 dark:text-amber-400";
    else color = "text-red-700 dark:text-red-400";
  }

  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <div className="relative h-14 w-14">
        <svg
          viewBox="0 0 52 52"
          className={`h-14 w-14 ${color}`}
          aria-hidden="true"
        >
          <circle
            cx="26"
            cy="26"
            r={radius}
            stroke="#e5e7eb" // track
            strokeWidth="4"
            fill="none"
          />
          <circle
            cx="26"
            cy="26"
            r={radius}
            stroke="currentColor"
            strokeWidth="4"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={circumference - dash}
            strokeLinecap="round"
          />
        </svg>

        {/* Centered score text */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-tight">
          <span className={`text-xs font-semibold ${color}`}>
            {clamped != null ? clamped : "—"}
          </span>
          <span className="text-[0.6rem] text-gray-500 dark:text-gray-400">/ {TOTAL_POINTS}</span>
        </div>
      </div>

      {/* Link to review page with score flag for future auto-expand */}
      <Link
        href={href}
        className="text-[0.7rem] font-medium text-blue-700 underline hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200"
      >
        Pt. details
      </Link>
      {score != null && docCeiling != null && docCeiling > score && (
        <span
          className="text-[0.65rem] leading-tight text-gray-500 dark:text-gray-400"
          title={`Up to ${docCeiling} if the maker publishes: ${(docMissing ?? []).join(", ")}. The machine itself doesn't change.`}
        >
          Up to {docCeiling} with full
          <br />
          documentation
        </span>
      )}
    </div>
  );
}

/** Place by score. Quiet on purpose; first place gets a yellow underline. */
function RankNumber({ rank }: { rank: number }) {
  return (
    <span data-rank={rank} className={`inline-block w-6 shrink-0 pt-0.5 text-center text-sm font-semibold tabular-nums ${rank === 1 ? "text-gray-900 underline decoration-[#ffcf33] decoration-[3px] underline-offset-4 dark:text-gray-100" : "text-gray-600 dark:text-gray-300"}`}>
      <span className="sr-only">Rank </span>{rank}
    </span>
  );
}

/** What this bender is best at. Links to the list it tops. */
function Labels({ items }: { items?: EarnedLabel[] }) {
  if (!items?.length) return null;
  const box = "rounded bg-[var(--hb-bg)] px-1.5 py-0.5 text-xs font-semibold text-[color:var(--hb-ink)]";
  return (
    <ul data-labels="" className="mt-1 flex flex-wrap gap-1">
      {items.map((l) => <li key={l.text} className="flex">{l.href ? <Link href={l.href} className={`${box} hover:underline`}>{l.text}</Link> : <span className={box}>{l.text}</span>}</li>)}
    </ul>
  );
}

function Pill({ children, active }: { children: React.ReactNode; active: boolean }) {
  return (
    <span
      className={[
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border",
        active
          ? "bg-emerald-50 border-emerald-400 text-emerald-700"
          : "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400",
      ].join(" ")}
    >
      {children}
    </span>
  );
}

const od = (row: LandingCompareRow) => ({ od: parseFloat(String(row.maxCapacity ?? "").replace(/[^0-9.]/g, "")) || 0, angle: row.bendAngle ?? null, price: row.priceMin });
const describe = (p: HeroPick) => `${p.od}" tube to ${p.angle}°${p.budget != null ? ` for under $${p.budget.toLocaleString("en-US")}` : ""}`;

/** Says the table ignores the picks at the top of the page, and offers to use them. Own state, so dragging the tube doesn't redraw the table. */
function NotFiltered({ rows, onUse }: { rows: LandingCompareRow[]; onUse: (p: HeroPick) => void }) {
  const [p, setP] = useState<HeroPick>(FIRST_PICK);
  useEffect(() => {
    const on = (e: Event) => setP((e as CustomEvent<HeroPick>).detail);
    window.addEventListener(HERO_CHANGE, on);
    return () => window.removeEventListener(HERO_CHANGE, on);
  }, []);
  const n = rows.filter((r) => canBend(od(r), p)).length;
  return (
    <div data-table-note="all" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-base text-gray-800 dark:text-gray-200">
      <p>This table lists every bender. The tube you bent above doesn&apos;t change it.</p>
      {n > 0 && n < rows.length && (
        <button type="button" onClick={() => onUse(p)} className="min-h-[44px] rounded-md border-2 border-[color:var(--hb-cta)] px-4 text-sm font-bold text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800">
          Show only the {n} that can bend {describe(p)}
        </button>
      )}
    </div>
  );
}

export default function LandingCompareSection({ rows, modelsCompared, previewMode }: Props) {
  const comparedCount =
    typeof modelsCompared === "number" ? modelsCompared : rows.length;
  const [minScore, setMinScore] = useState<number>(0);
  const [power, setPower] = useState<"any" | "manual" | "hydraulic">("any");
  const [origin, setOrigin] = useState<"any" | "usaOnly">("any");
  const [mandrelOnly, setMandrelOnly] = useState(false);
  // What was picked in the hero, once someone asks to see every match.
  const [pick, setPick] = useState<HeroPick | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      setPick((e as CustomEvent<HeroPick>).detail);
      setMinScore(0); setPower("any"); setOrigin("any"); setMandrelOnly(false);
    };
    window.addEventListener(HERO_EVENT, on);
    return () => window.removeEventListener(HERO_EVENT, on);
  }, []);

  const filtered = useMemo(() => {
    const list = rows.slice().sort((a, b) => {
      const sa = a.score ?? -1;
      const sb = b.score ?? -1;
      if (sa === sb) return a.name.localeCompare(b.name);
      return sb - sa;
    });

    return list.filter((row) => {
      if (minScore > 0 && (row.score ?? 0) < minScore) return false;

      const opts = powerOptions(row.powerType);
      if (power === "manual" && !opts.manual) return false;
      if (power === "hydraulic" && !opts.hydraulic) return false;

      if (origin === "usaOnly" && !classifyOrigin(row.country).usa) return false;

      if (mandrelOnly && !isMandrelOn(row.mandrel)) return false;

      if (pick && !canBend(od(row), pick)) return false;

      return true;
    });
  }, [rows, minScore, power, origin, mandrelOnly, pick]);

  // Place among all the benders, so filtering never makes a lower one look like first.
  const rankOf = (row: LandingCompareRow) => 1 + rows.filter((r) => (r.score ?? -1) > (row.score ?? -1)).length;

  return (
    <section id="compare-table" className="mt-10 scroll-mt-20 rounded-xl border border-gray-200 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70 p-4 shadow-sm backdrop-blur">
      <div className="mb-4 flex flex-col gap-4">
        <div>
          <h2 className="text-2xl font-bold">
            {filtered.length === rows.length ? `All ${comparedCount} benders, highest score first` : `${filtered.length} of ${rows.length} benders, highest score first`}
          </h2>
          {pick ? (
            <p data-table-note="picked" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-[var(--hb-btn)] px-4 py-2 text-base font-semibold text-[color:var(--hb-btn-ink)]">
              Only showing benders that can bend {describe(pick)}.
              <button type="button" onClick={() => setPick(null)} className="min-h-[44px] underline">Show all {rows.length}</button>
            </p>
          ) : <NotFiltered rows={rows} onUse={setPick} />}
          {previewMode && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Showing the most complete models while we finish verifying the rest.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden sm:inline-block text-[0.7rem] uppercase tracking-wide text-gray-600 dark:text-gray-300">
            Filters
          </span>
          <div className="flex flex-wrap gap-2 text-xs">
            <label className="flex items-center gap-1">
              <span className="text-gray-600 dark:text-gray-400">Min score</span>
              <select
                className="rounded border border-gray-300 bg-white dark:bg-gray-900 px-2 py-1"
                value={String(minScore)}
                onChange={(e) => setMinScore(Number(e.target.value) || 0)}
              >
                <option value="0">Any</option>
                <option value="60">60+</option>
                <option value="70">70+</option>
                <option value="80">80+</option>
                <option value="90">90+</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              <span className="text-gray-600 dark:text-gray-400">Power</span>
              <select
                className="rounded border border-gray-300 bg-white dark:bg-gray-900 px-2 py-1"
                value={power}
                onChange={(e) => setPower(e.target.value as typeof power)}
              >
                <option value="any">Any</option>
                <option value="manual">Manual</option>
                <option value="hydraulic">Hydraulic</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              <span className="text-gray-600 dark:text-gray-400">Origin</span>
              <select
                className="rounded border border-gray-300 bg-white dark:bg-gray-900 px-2 py-1"
                value={origin}
                onChange={(e) => setOrigin(e.target.value as typeof origin)}
              >
                <option value="any">Any</option>
                <option value="usaOnly">Made in USA claim</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                className="h-3 w-3"
                checked={mandrelOnly}
                onChange={(e) => setMandrelOnly(e.target.checked)}
              />
              <span className="text-gray-600 dark:text-gray-400">Mandrel-ready only</span>
            </label>
          </div>
        </div>
      </div>

      {/* Phones: the four things people look for, no side-scrolling. The full table starts at tablet width. */}
      <ul data-phone-list="" className="divide-y divide-gray-200 dark:divide-gray-700 md:hidden">
        {filtered.length === 0 && <li className="py-6 text-center text-sm">No models match the current filters. Try relaxing your filters.</li>}
        {filtered.map((row) => (
          <li key={row.id} className="flex items-start gap-3 py-3">
            <RankNumber rank={rankOf(row)} />
            <div className="min-w-0 flex-1">
              <Link href={`/reviews/${row.slug}`} className="inline-block py-0.5 font-semibold leading-snug text-gray-900 underline-offset-2 hover:underline dark:text-gray-100">{row.name}</Link>
              <p className="text-sm tabular-nums text-gray-900 dark:text-gray-100">{formatPriceRange(row.priceMin, row.priceMax)}</p>
              <p className="text-sm text-gray-600 dark:text-gray-300">Up to {formatOd(row.maxCapacity)} tube{powerWords(row.powerType) && `, ${powerWords(row.powerType)}`}</p>
              <Labels items={row.labels} />
            </div>
            <Link href={`/reviews/${row.slug}#score`} aria-label={`${row.name}: ${row.score ?? "no"} points out of ${TOTAL_POINTS}. See the point details`} className="min-w-[3.5rem] shrink-0 text-right text-gray-900 dark:text-gray-100">
              <span className="block text-2xl font-bold leading-none tabular-nums">{row.score ?? "—"}<span className="text-xs font-medium text-gray-600 dark:text-gray-300">/{TOTAL_POINTS}</span></span>
              <span className="mt-1 inline-block py-1 text-xs underline">Pt. details</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-[820px] w-full text-sm">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800 text-xs uppercase tracking-wide text-gray-600 dark:text-gray-200">
              <th className="px-3 py-2 text-left">Model</th>
              <th className="px-3 py-2 text-left">Rating</th>
              <th className="px-3 py-2 text-left">Price (complete setup)</th>
              <th className="px-3 py-2 text-left">Max Diameter</th>
              <th className="px-3 py-2 text-left">Power</th>
              <th className="px-3 py-2 text-left">Made in</th>
              <th className="px-3 py-2 text-left">Available Mandrel Bending</th>
              <th className="px-3 py-2 text-left">S-bend</th>
              <th className="px-3 py-2 text-left">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white dark:bg-gray-900">
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="px-3 py-6 text-center text-sm text-gray-500 dark:text-gray-400"
                >
                  No models match the current filters. Try relaxing your filters.
                </td>
              </tr>
            )}
            {filtered.map((row, index) => {
              const imgSrc = displayImage(row.image, 480);
              return (
                <tr
                  key={row.id}
                  className={`transition-colors hover:bg-orange-50/50 dark:hover:bg-gray-800/60 ${
                    index % 2 === 1 ? "bg-gray-50/40 dark:bg-gray-800/30" : ""
                  }`}
                >
                  <td className="px-3 py-3 align-middle">
                    <div className="flex items-center gap-3">
                      <div className="hidden sm:block">
                        <RankNumber rank={rankOf(row)} />
                      </div>
                      <div className="h-14 w-20 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800 flex-shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imgSrc}
                          alt={row.name}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                      <div className="flex flex-col">
                        <Link
                          href={`/reviews/${row.slug}`}
                          className="text-sm font-semibold text-gray-900 dark:text-gray-100 hover:underline"
                        >
                          {row.name}
                        </Link>
                        <Labels items={row.labels} />
                        {/* Only when it adds something the name doesn't already say. */}
                        {[row.brand, row.model].filter(Boolean).join(" ") !== row.name && (row.brand || row.model) && (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {[row.brand, row.model].filter(Boolean).join(" ")}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <ScoreCircle
                      score={row.score}
                      href={`/reviews/${row.slug}#score`}
                      docCeiling={row.docCeiling}
                      docMissing={row.docMissing}
                    />
                  </td>
                  <td className="px-3 py-3 align-middle text-sm text-gray-800 dark:text-gray-200">
                    {formatPriceRange(row.priceMin, row.priceMax)}
                  </td>
                  <td className="px-3 py-3 align-middle text-sm text-gray-800 dark:text-gray-200">
                    {formatOd(row.maxCapacity)}
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <PowerPills value={row.powerType} />
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <MadeInBadge country={row.country} />
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <MandrelPill value={row.mandrel} />
                    {MANDREL_KITS[row.id] && <div className="mt-1 text-xs text-gray-600 dark:text-gray-400">{MANDREL_KITS[row.id]!.short}</div>}
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <SBendPill value={row.sBend} />
                  </td>
                  <td className="px-3 py-3 align-middle">
                    <Link
                      href={`/reviews/${row.slug}`}
                      className="inline-flex items-center rounded border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        <span className="font-semibold">“Up to 60 with full documentation”</span> means the maker is losing points for things it
        hasn&apos;t published, like a manual, an official video or where parts are made. The bender could score that high without
        changing. <span className="font-semibold">True S-bend</span> means two opposite bends with 0.125&quot; or less of straight tube between them.
        Prices are regular prices for a complete setup.{" "}
        <Link href="/pricing" className="underline">
          How we handle prices
        </Link>
        {" · "}
        <Link href="/scoring/changelog" className="underline">
          Scoring changelog
        </Link>
      </p>
    </section>
  );
}
