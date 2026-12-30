// components/ScoringAndSources.tsx
//
// The single per-model "how every point was earned" section. For each of the
// scoring categories it shows, stacked:
//   (a) the score        — points / max, colored
//   (b) how it's scored  — the method (same info as /scoring)
//   (c) this machine     — the model-specific reasoning
//   (d) sources          — the citations backing that category's data
//
// Native <details> per row (no client JS): scan the scores, click any to see
// the full justification + proof. Replaces the old duplicate score breakdowns
// and the separate citation panel.

import { MANDREL_KITS } from "../lib/mandrelKit";
import { SCORING_CATEGORIES, TOTAL_POINTS, type ProductScore } from "../lib/scoring";
import {
  CATEGORY_CITATION_FIELDS,
  CITATION_FIELD_LABELS,
} from "../lib/scoringExplainers";
import { SCORING_RULES } from "../lib/scoringRules";
import ScoreRules from "./ScoreRules";

type Props = {
  score: ProductScore;
  /** Merged product (base + published overlay), carrying the <field>Source* citation keys. */
  product: Record<string, any>;
};

type Citation = {
  field: string;
  label: string;
  value: string;
  source: string;
  accessed: string;
  notes: string;
  by: string;
};

function str(v: unknown): string {
  return v == null ? "" : String(v).trim();
}

/** Owner's reviewer code, credited when they sign off an AI-researched field. */
const OWNER_REVIEWER_CODE = "JRG1001";

/**
 * Who stands behind a citation. AI-researched fields (UserCode "AI") only go
 * public after the owner ticks "verified" in admin, so credit both honestly.
 */
function citationByline(product: Record<string, any>, field: string, by: string): string {
  if (by.toUpperCase() !== "AI") return by ? `Verified by ${by}` : "";
  const verified = product?.verified?.[field] === true;
  return verified ? `Researched by AI · verified by ${OWNER_REVIEWER_CODE}` : "Researched by AI";
}

function citationsForCategory(
  product: Record<string, any>,
  catKey: string,
): Citation[] {
  const fields = CATEGORY_CITATION_FIELDS[catKey] ?? [];
  const out: Citation[] = [];
  for (const f of fields) {
    const source = str(product[`${f}Source1`]);
    const accessed = str(product[`${f}Source2`]);
    const notes = str(product[`${f}Notes`]);
    const by = str(product[`${f}UserCode`]);
    if (!source && !accessed && !notes && !by) continue; // no proof recorded yet
    out.push({
      field: f,
      label: CITATION_FIELD_LABELS[f] ?? f,
      value: str(product[f]),
      source,
      accessed,
      notes,
      by: citationByline(product, f, by),
    });
  }
  return out;
}

function badgeClass(points: number, max: number): string {
  if (!max) return "bg-gray-300 text-gray-800";
  const r = points / max;
  if (r >= 0.8) return "bg-emerald-700 text-white";
  if (r >= 0.6) return "bg-amber-400 text-gray-900";
  if (r >= 0.4) return "bg-orange-300 text-gray-900";
  return "bg-red-700 text-white";
}

/** What a maker's own site says about instructions when no manual is online. Never changes points. */
const OFFLINE_MANUAL: { id: RegExp; text: string; url: string }[] = [
  {
    id: /^roguefab-/,
    text: "RogueFab's manual isn't online. Its FAQ says you can get its “detailed full-color instructions” from the company “if you've lost them”, which suggests they come with the weld-together kit. It still scores 0 here.",
    url: "https://www.roguefab.com/faqs/",
  },
];

export default function ScoringAndSources({ score, product }: Props) {
  const breakdown = Array.isArray(score?.breakdown) ? score.breakdown : [];
  const byKey = new Map<string, (typeof breakdown)[number]>();
  for (const item of breakdown) {
    const k = (item as any)?.key;
    if (typeof k === "string" && k.trim() !== "") byKey.set(k, item);
  }

  return (
    <section id="score" className="scroll-mt-20 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shadow-sm sm:p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          How this score was earned
        </h2>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {score?.total ?? "—"} / {TOTAL_POINTS}
        </span>
      </div>
      <p className="mt-1 text-[0.72rem] text-gray-600 dark:text-gray-400">
        Open any line to see its points table, how this bender did, and our sources.
      </p>

      <div className="mt-3 divide-y divide-gray-200 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
        {SCORING_CATEGORIES.map((cat) => {
          const hit = byKey.get(cat.key);
          const pts = hit?.points ?? 0;
          const max = hit?.maxPoints ?? cat.maxPoints ?? 0;
          const cites = citationsForCategory(product, cat.key);
          const kit = cat.key === "mandrelCompatibility" ? MANDREL_KITS[str(product.id)] : undefined;
          const offline =
            cat.key === "easeOfUseSetup" && !/^(yes|true|1)$/i.test(str(product.hasManual))
              ? OFFLINE_MANUAL.find((m) => m.id.test(str(product.id)))
              : undefined;

          return (
            <details key={cat.key} className="group px-3 py-2">
              <summary className="flex cursor-pointer select-none items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                  <span className="inline-block text-lg leading-none text-gray-400 transition group-open:rotate-90" aria-hidden="true">
                    ›
                  </span>
                  {cat.name}
                </span>
                <span className="flex items-center gap-2">
                  {cites.length > 0 ? (
                    <span className="hidden text-[0.6rem] font-semibold uppercase tracking-wide text-emerald-700 sm:inline dark:text-emerald-400">
                      {cites.length} source{cites.length === 1 ? "" : "s"}
                    </span>
                  ) : (
                    <span className="hidden text-[0.6rem] uppercase tracking-wide text-gray-600 sm:inline dark:text-gray-400">
                      no source yet
                    </span>
                  )}
                  <span
                    className={`inline-flex min-w-[4.5rem] whitespace-nowrap justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${badgeClass(
                      pts,
                      max,
                    )}`}
                  >
                    {pts}/{max} pts
                  </span>
                </span>
              </summary>

              <div className="mt-3 space-y-4 pb-2 text-xs sm:pl-5">
                <div className="max-w-2xl space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                  <p className="text-gray-600 dark:text-gray-400">{SCORING_RULES[cat.key]?.summary}</p>
                  {hit?.reasoning && (
                    <p>
                      <span className="font-semibold text-gray-900 dark:text-gray-100">This bender: </span>
                      {hit.reasoning}
                    </p>
                  )}
                  {kit && (
                    <p>
                      {kit.text}{" "}
                      <a href={kit.kitUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline dark:text-blue-400">The kit</a>{" · "}
                      <a href={kit.mandrelUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline dark:text-blue-400">The mandrel attachment</a>
                    </p>
                  )}
                  {offline && (
                    <p>
                      {offline.text}{" "}
                      <a href={offline.url} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline dark:text-blue-400">RogueFab FAQ</a>
                    </p>
                  )}
                </div>
                <ScoreRules catKey={cat.key} earned={hit?.earned ?? []} />
                <div>
                  <div className="font-semibold text-gray-700 dark:text-gray-300">Sources</div>
                  {cites.length === 0 ? (
                    <p className="text-gray-600 dark:text-gray-400">No source recorded for this category yet.</p>
                  ) : (
                    <ul className="mt-1 space-y-1.5">
                      {cites.map((c) => (
                        <li
                          key={c.field}
                          className="rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 px-2 py-1.5"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-2 text-gray-800 dark:text-gray-200">
                            <span className="font-semibold">{c.label}</span>
                            {c.value && <span className="text-gray-500 dark:text-gray-400">= {c.value}</span>}
                          </div>
                          {c.source && (
                            <div className="mt-0.5 break-all text-gray-600 dark:text-gray-400">
                              {/^https?:\/\//i.test(c.source) ? (
                                <a
                                  href={c.source}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow"
                                  className="text-blue-600 dark:text-blue-400 underline"
                                >
                                  {c.source}
                                </a>
                              ) : (
                                c.source
                              )}
                            </div>
                          )}
                          <div className="mt-0.5 flex flex-wrap gap-x-3 text-[0.65rem] text-gray-600 dark:text-gray-400">
                            {c.accessed && <span>Accessed {c.accessed}</span>}
                            {c.by && <span>{c.by}</span>}
                            {c.notes && <span className="text-gray-500 dark:text-gray-400">{c.notes}</span>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </details>
          );
        })}
      </div>

      {product.citationsRaw ? (
        <details className="mt-3 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 px-3 py-2">
          <summary className="cursor-pointer text-[0.72rem] font-medium text-gray-700 dark:text-gray-300">
            Raw citation log
          </summary>
          <pre className="mt-2 max-h-52 overflow-auto rounded bg-white dark:bg-gray-900 px-2 py-1 text-[0.65rem] text-gray-800 dark:text-gray-200">
            {String(product.citationsRaw).trim()}
          </pre>
        </details>
      ) : null}
    </section>
  );
}
