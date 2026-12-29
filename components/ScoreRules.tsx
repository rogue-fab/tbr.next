import { SCORING_RULES, pts } from "../lib/scoringRules";

/**
 * The points table for one scoring category. With `earned` (a review), it also
 * marks the rows this machine earned.
 */
export default function ScoreRules({ catKey, earned }: { catKey: string; earned?: string[] }) {
  const rules = SCORING_RULES[catKey];
  if (!rules) return null;
  const got = new Set(earned ?? []);
  const review = earned != null;

  return (
    <div className="space-y-3 text-sm">
      <div className={rules.parts.length > 1 ? "grid items-start gap-4 md:grid-cols-2" : "max-w-xl"}>
        {rules.parts.map((part) => {
          const total = part.rows.reduce((s, r) => s + (got.has(r.id) ? r.points : 0), 0);
          return (
            <div key={part.title} className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
              <div className="flex items-baseline justify-between gap-3 bg-gray-100 px-3 py-2 dark:bg-gray-800">
                <span className="font-semibold text-gray-900 dark:text-gray-100">{part.title}</span>
                <span className="whitespace-nowrap text-xs text-gray-600 dark:text-gray-300">
                  {review ? `${total} of ${part.max} pts` : `0–${part.max} points`}
                </span>
              </div>
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-t border-gray-200 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                    <th scope="col" className="px-3 py-1.5 font-medium">{part.column}</th>
                    <th scope="col" className="w-px whitespace-nowrap px-3 py-1.5 text-right font-medium">
                      {part.kind === "checklist" ? "Points each" : "Points"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {part.rows.map((r) => {
                    const on = got.has(r.id);
                    const good = on && r.points > 0;
                    return (
                      <tr
                        key={r.id}
                        data-earned={on || undefined}
                        className={`border-t border-gray-200 dark:border-gray-700 ${
                          good ? "bg-emerald-50 dark:bg-emerald-950/40" : on ? "bg-amber-50 dark:bg-amber-950/40" : ""
                        }`}
                      >
                        <td className={`px-3 py-1.5 ${review && !on ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-gray-100"}`}>
                          <span className={on ? "font-semibold" : ""}>{r.label}</span>{" "}
                          {on && (
                            <span className={`ml-1 whitespace-nowrap text-xs font-semibold ${good ? "text-emerald-700 dark:text-emerald-400" : "text-amber-800 dark:text-amber-300"}`}>
                              {part.kind === "checklist" ? "✓ Yes" : "← This bender"}
                            </span>
                          )}
                          {review && !on && part.kind === "checklist" && (
                            <span className="ml-1 whitespace-nowrap text-xs">Not found</span>
                          )}
                          {r.note && <span className="block text-xs text-gray-500 dark:text-gray-400">{r.note}</span>}
                        </td>
                        <td className={`whitespace-nowrap px-3 py-1.5 text-right align-top tabular-nums ${on ? "font-semibold text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}`}>
                          {pts(r.points)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      {rules.notes && (
        <ul className="max-w-2xl list-disc space-y-1 pl-5 text-xs text-gray-600 dark:text-gray-400">
          {rules.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </div>
  );
}
