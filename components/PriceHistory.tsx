// Dated price record for one model. Only shows prices backed by a dated copy of the maker's page (see lib/priceAudit.ts).
import type { PriceChange, PriceHeld } from "../lib/priceAudit";
import { money } from "../lib/priceAudit";

const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const part = (l: string) => l.replace(/, (\w+)$/, " ($1)");
const A = ({ href, children }: { href?: string; children: React.ReactNode }) =>
  href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{children}</a> : <>{children}</>;

export default function PriceHistory({ changes, held }: { changes: PriceChange[]; held: PriceHeld[] }) {
  if (!changes.length && !held.length) return null;
  return (
    <section id="price-history" className="mt-4 scroll-mt-20 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Price history</h2>
      {changes.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-200 dark:divide-gray-700">
          {changes.map((c) => (
            <li key={c.id} className="py-2.5 text-sm text-gray-700 dark:text-gray-300">
              <span className="block text-base text-gray-900 dark:text-gray-100">
                {part(c.label)}: <strong className="tabular-nums">{money(c.to)}</strong>, {c.to > c.from ? "up" : "down"} from <span className="tabular-nums">{money(c.from)}</span>
              </span>
              <A href={c.toUrl}>New price</A> seen {day(c.foundAt)}. <A href={c.fromUrl}>Old price</A> last seen {day(c.fromSeen)}.
            </li>
          ))}
        </ul>
      )}
      {held.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold text-gray-900 dark:text-gray-100">Same price on both dates</h3>
          <ul className="mt-1 space-y-1 text-sm text-gray-700 dark:text-gray-300">
            {held.map((h) => (
              <li key={h.label}>{part(h.label)}: <span className="tabular-nums">{money(h.price)}</span> on <A href={h.firstUrl}>{day(h.first)}</A> and <A href={h.lastUrl}>{day(h.last)}</A></li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">Regular prices as listed on the maker&apos;s or seller&apos;s page on those dates. Older dates link to a saved copy where one is public. Prices may have changed since, so check before you buy.</p>
    </section>
  );
}
