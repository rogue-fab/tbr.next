import Link from "next/link";
import { JOBS } from "../../lib/bestFor";
import type { Pair } from "../../lib/headToHead";

const LINK = "font-medium text-[color:var(--hb-cta-link)] underline underline-offset-2";

/** Links to the "best for" pages and the head-to-heads. */
export default function MoreComparisons({ pairs, skip, jobs = true }: { pairs: Pair[]; skip?: string; jobs?: boolean }) {
  const p = pairs.filter((x) => x.slug !== skip), j = jobs ? JOBS.filter((x) => x.slug !== skip) : [];
  if (!p.length && !j.length) return null;
  return (
    <div className={`grid gap-8 ${p.length && j.length ? "sm:grid-cols-2" : ""}`}>
      {j.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Best benders for a job</h2>
          <ul className="mt-2">{j.map((x) => <li key={x.slug}><Link href={`/best/${x.slug}`} className={`${LINK} inline-block py-1.5`}>{x.short}</Link></li>)}</ul>
        </div>
      )}
      {p.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Head to head</h2>
          <ul className="mt-2">{p.map((x) => <li key={x.slug}><Link href={`/compare/${x.slug}`} className={`${LINK} inline-block py-1.5`}>{x.a.name} vs {x.b.name}</Link></li>)}</ul>
        </div>
      )}
    </div>
  );
}
