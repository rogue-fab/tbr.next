// Customer view of how a complete-setup price adds up. Server component, no script sent to the page.
import Link from "next/link";
import { dieBasis, lineTotal, priceLines, type PriceEnd } from "../lib/priceBasis";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function Equation({ p, end, title, note, pending }: { p: any; end: PriceEnd; title: string; note: string; pending: string[] }) {
  const lines = priceLines(p, end);
  if (!lines.length) return null;
  const fixing = (key: string) => pending.includes(`${key}Price${end}`) || (key === "stand" && pending.includes("standStatus"));
  return (
    <div>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title} <span className="font-normal text-gray-600 dark:text-gray-400">{note}</span></h3>
      <ul className="mt-2 flex flex-col gap-x-3 gap-y-1 tabular-nums sm:flex-row sm:flex-wrap sm:items-start">
        {lines.map((l, i) => (
          <li key={l.key} className="flex items-baseline justify-between gap-3 sm:justify-start">
            {i > 0 && <span aria-hidden className="hidden text-gray-500 sm:inline">+</span>}
            <span className="flex flex-1 flex-row-reverse items-baseline justify-between gap-2 sm:block">
              <span className="block text-base text-gray-900 dark:text-gray-100">{usd(l.amount)}</span>
              <span className="block max-w-[15rem] text-xs text-gray-600 dark:text-gray-400">{l.label}{fixing(l.key) ? ": being corrected" : l.zero ? `: ${l.zero}` : l.amount > 0 && l.required ? " (required)" : l.amount > 0 && end === "Max" ? " (optional)" : ""}</span>
            </span>
          </li>
        ))}
        <li className="flex items-baseline justify-between gap-3 border-t border-gray-300 pt-1 dark:border-gray-700 sm:border-0 sm:pt-0">
          <span aria-hidden className="hidden text-gray-500 sm:inline">=</span>
          <span className="flex flex-1 flex-row-reverse items-baseline justify-between sm:block">
            <span className="block text-base font-semibold text-gray-900 dark:text-gray-100">{usd(lineTotal(lines))}</span>
            <span className="block text-xs text-gray-600 dark:text-gray-400">Total</span>
          </span>
        </li>
      </ul>
    </div>
  );
}

export default function PriceMathCard({ product, checked, pending = [] }: { product: any; checked: Record<string, number[]>; pending?: string[] }) {
  const d = dieBasis(product, checked);
  if (!priceLines(product, "Min").length) return null;
  const hold = "We're re-checking exactly which set this price covers.";
  return (
    <section id="price" className="scroll-mt-20 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">How the price adds up</h2>
      <div className="mt-3 space-y-5">
        <Equation p={product} end="Min" title="Starting price" note="(this one counts toward the score)" pending={pending} />
        <Equation p={product} end="Max" title="Highest price" note="(never affects the score)" pending={pending} />
      </div>
      {pending.length > 0 && <p className="mt-3 text-sm text-amber-800 dark:text-amber-300">We found a mistake in the parts marked “being corrected”. The total and score will be updated once the fix is reviewed.</p>}
      {d && (
        <div className="mt-5 border-t border-gray-200 pt-4 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-300">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100">Which dies we priced</h3>
          {d.included ? <p className="mt-1">No extra cost: {d.included}.</p> : (
            <dl className="mt-1 space-y-1">
              <div><dt className="inline font-medium text-gray-900 dark:text-gray-100">Least expensive: </dt><dd className="inline">{d.min ?? hold}</dd></div>
              <div><dt className="inline font-medium text-gray-900 dark:text-gray-100">Most expensive: </dt><dd className="inline">{d.max ?? hold}</dd></div>
            </dl>
          )}
          <p className="mt-2 font-medium text-gray-900 dark:text-gray-100">Left out:</p>
          <ul className="list-disc pl-5">{d.leftOut.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">Regular prices only. Sales aren&apos;t counted. <Link href="/pricing" className="underline">How we handle prices</Link></p>
    </section>
  );
}
