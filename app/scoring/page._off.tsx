import { pageMeta } from "../../lib/pageMeta";
import React from "react";
import Link from "next/link";
import ScoreRules from "../../components/ScoreRules";
import { SCORING_CATEGORIES, TOTAL_POINTS } from "../../lib/scoring";
import { SCORING_RULES } from "../../lib/scoringRules";
import { getAllTubeBendersWithOverlay } from "../../lib/catalogOverlay";
import { selectPublicModels } from "../../lib/completeness";

// Built ahead of time, then refreshed hourly or as soon as something is published.
export const revalidate = 3600;

export const metadata = pageMeta({
  title: "How We Score Tube Benders: the Full Points Tables",
  description: "14 categories, 100 points, and the full points table for each one. The same tables apply to every brand.",
  path: "/scoring",
});

function toNum(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The highest published figure, and every model that shares it. */
function leaders(all: any[], read: (p: any) => unknown): { value: number; models: string[] } | null {
  let best: { value: number; models: string[] } | null = null;
  for (const p of all) {
    const value = toNum(read(p));
    if (value == null) continue;
    const name = [p?.brand, p?.model].filter(Boolean).join(" ").trim() || String(p?.id ?? "");
    if (!best || value > best.value) best = { value, models: [name] };
    else if (value === best.value) best.models.push(name);
  }
  return best;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900 sm:p-6";
const H2 = "text-xl font-semibold text-gray-900 dark:text-gray-100";
const BODY = "text-sm text-gray-600 dark:text-gray-400";

export default async function ScoringPage() {
  const all = selectPublicModels((await getAllTubeBendersWithOverlay()) as any[]).visible;
  const best = [
    { label: "Largest round tube", unit: "\"", top: leaders(all, (p) => p?.maxCapacity) },
    { label: "Largest bend", unit: "°", top: leaders(all, (p) => p?.maxBendAngle ?? p?.bendAngle) },
    { label: "Thickest wall on 1-3/4\" tube", unit: "\"", top: leaders(all, (p) => p?.wallThicknessCapacity) },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
        <header className="max-w-2xl space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 sm:text-4xl">How we score tube benders</h1>
          <p className={BODY}>
            Every bender is scored out of {TOTAL_POINTS} points in {SCORING_CATEGORIES.length} categories. The same tables apply to every brand,
            including RogueFab, which our founder owns.
          </p>
          <p className={BODY}>
            If a maker doesn&apos;t publish something, it scores 0 for that item. We don&apos;t guess.
          </p>
          <p className={BODY}>
            Each review marks the rows that bender earned and links to our sources. See the{" "}
            <Link href="/reviews" className="underline">reviews</Link>, <Link href="/pricing" className="underline">how we handle prices</Link>, or
            the <Link href="/scoring/changelog" className="underline">list of rule changes</Link>. New to bending? Start with <Link href="/springback" className="underline">springback and radial spring</Link>.
          </p>
        </header>

        <section className={CARD}>
          <h2 className={H2}>Where the {TOTAL_POINTS} points come from</h2>
          <table className="mt-4 w-full border-collapse text-left text-sm">
            <thead>
              <tr className="text-xs text-gray-500 dark:text-gray-400">
                <th scope="col" className="py-2 pr-3 font-medium">Category</th>
                <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">What it measures</th>
                <th scope="col" className="w-px whitespace-nowrap py-2 text-right font-medium">Most you can earn</th>
              </tr>
            </thead>
            <tbody>
              {SCORING_CATEGORIES.map((cat) => (
                <tr key={cat.key} className="border-t border-gray-200 align-top dark:border-gray-700">
                  <td className="py-2 pr-3 font-medium text-gray-900 dark:text-gray-100">
                    <a href={`#${cat.key}`} className="underline decoration-gray-300 underline-offset-2 hover:decoration-current">{cat.name}</a>
                  </td>
                  <td className="hidden py-2 pr-3 text-gray-600 dark:text-gray-400 sm:table-cell">{SCORING_RULES[cat.key]?.summary}</td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums text-gray-900 dark:text-gray-100">{cat.maxPoints} pts</td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-300 font-semibold text-gray-900 dark:border-gray-600 dark:text-gray-100">
                <td className="py-2 pr-3">Total</td>
                <td className="hidden sm:table-cell" />
                <td className="whitespace-nowrap py-2 text-right tabular-nums">{SCORING_CATEGORIES.reduce((s, c) => s + c.maxPoints, 0)} pts</td>
              </tr>
            </tbody>
          </table>
        </section>

        {SCORING_CATEGORIES.map((cat) => (
          <section key={cat.key} id={cat.key} className={`${CARD} scroll-mt-20`}>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className={H2}>{cat.name}</h2>
              <span className="whitespace-nowrap text-sm font-semibold text-gray-900 dark:text-gray-100">0–{cat.maxPoints} points</span>
            </div>
            <p className={`mb-4 mt-1 max-w-2xl ${BODY}`}>{SCORING_RULES[cat.key]?.summary}</p>
            <ScoreRules catKey={cat.key} />
          </section>
        ))}

        <section className={CARD}>
          <h2 className={H2}>Highest published figures</h2>
          <p className={`mt-1 ${BODY}`}>These don&apos;t affect any score. The points tables stay the same when we add a bender.</p>
          <table className="mt-4 w-full border-collapse text-left text-sm text-gray-900 dark:text-gray-100">
            <tbody>
              {best.map(({ label, unit, top }) => (
                <tr key={label} className="border-t border-gray-200 align-top dark:border-gray-700">
                  <th scope="row" className="py-2 pr-3 font-medium">{label}</th>
                  <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{top ? `${top.value}${unit}` : "Not published"}</td>
                  <td className="py-2 text-gray-600 dark:text-gray-400">{top?.models.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
