import { JOBS } from "./bestFor";
import type { ModelFacts } from "./modelFacts";

export type EarnedLabel = { text: string; /** The page that explains it. */ href?: string };

/** What each bender is best at, from live data. Ties all get the label. Prices still being corrected can't win one. */
export function earnedLabels(all: ModelFacts[]): Record<string, EarnedLabel[]> {
  const out: Record<string, EarnedLabel[]> = {};
  const give = (among: ModelFacts[], value: (m: ModelFacts) => number | null, text: (best: number) => string, href?: string) => {
    const best = Math.max(...among.map((m) => value(m) ?? -Infinity));
    if (!Number.isFinite(best)) return;
    for (const m of among) if (value(m) === best) (out[m.id] ??= []).push({ text: text(best), ...(href ? { href } : {}) });
  };
  const job = (slug: string, text: string) => {
    const j = JOBS.find((x) => x.slug === slug);
    if (j) give(all.filter(j.fits), (m) => m.score, () => text, `/best/${slug}`);
  };
  give(all, (m) => m.score, () => "Highest score");
  give(all.filter((m) => m.price != null && !m.pending), (m) => -m.price!, () => "Lowest price");
  job("tube-benders-under-1500", "Top under $1,500");
  job("2-1-2-inch-tube-benders", "Top for 2-1/2\" tube");
  job("manual-tube-benders", "Top manual bender");
  job("made-in-usa-tube-benders", "Top “Made in USA” claim");
  give(all, (m) => m.angle, (n) => `Biggest bend, ${n}°`);
  return out;
}
