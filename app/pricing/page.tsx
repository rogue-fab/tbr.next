import { pageMeta } from "../../lib/pageMeta";
import Link from "next/link";

export const metadata = pageMeta({
  title: "How We Handle Tube Bender Prices",
  description:
    "We compare regular prices for complete, working setups. Sales, coupons and clearance items are never counted, for any brand.",
  path: "/pricing",
});

const UPDATED = "December 29, 2026";
const H2 = "mt-8 text-lg font-semibold";
const UL = "mt-2 list-disc space-y-1 pl-5";

export default function PricingPage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">How we handle prices</h1>
      <p className="mt-1 text-xs text-muted-foreground">Last updated {UPDATED}</p>

      <ul className="mt-6 list-disc space-y-1 pl-5">
        <li>We compare <strong>regular prices</strong>. Sales are never counted.</li>
        <li>We price a <strong>complete setup that can bend tube</strong>, not a bare frame.</li>
        <li>Every brand gets the same rules, including RogueFab, which our founder owns.</li>
        <li>These rules are new. We&apos;re still correcting some older prices, and a person reviews each one first.</li>
      </ul>

      <h2 className={H2}>Sales and discounts</h2>
      <p className="mt-2">
        A sale ends, but a score stays up. If we counted sales, a brand could raise its score with a weekend discount, and the
        number would be wrong again on Monday. So we don&apos;t count:
      </p>
      <ul className={UL}>
        <li>sale prices, holiday sales and coupon codes</li>
        <li>discounts taken off in the cart</li>
        <li>discounts for buying several things at once</li>
        <li>blemished, overstock, used or open-box items</li>
      </ul>
      <p className="mt-2">When a page shows an old price and a sale price, we use the old one. If we can&apos;t tell what the regular price is, we keep the last regular price we confirmed.</p>
      <p className="mt-2">
        <strong>The 90-day rule:</strong> if a &quot;sale&quot; has been running every time we check for 90 days, it isn&apos;t a sale. That price becomes the
        regular price here.
      </p>
      <p className="mt-2">This means you may pay less than the price we show. Check the maker&apos;s site before you buy.</p>

      <h2 className={H2}>Starting price</h2>
      <p className="mt-2">This is the cheapest complete setup the maker sells, and it&apos;s the price we score. It includes:</p>
      <ul className={UL}>
        <li><strong>The bender.</strong> If it can&apos;t run without a cylinder or pump, those are included.</li>
        <li><strong>One complete die set for round tube,</strong> with every piece it needs to make a bend. If the maker sells 180° sets, we use those, not the cheaper 90° or 120° ones.</li>
        <li><strong>A stand, if the bender needs one.</strong> If the maker doesn&apos;t sell one, we add $200, because you&apos;ll have to buy or build it. If the bender works without one, we add nothing.</li>
      </ul>
      <p className="mt-2">Every review shows this sum, part by part.</p>
      <p className="mt-2">We price each brand on parts it sells itself, even if another store has a cheaper part that fits.</p>

      <h2 className={H2}>Highest price</h2>
      <p className="mt-2">
        This is the top version of those same parts: the best frame finish and built-in upgrades, the most expensive round-tube die set in
        inch sizes, the strongest power option and the best stand.
      </p>
      <p className="mt-2">It leaves out storage racks, square, pipe and metric dies, spare tooling, lubricant, software, shipping and tax. The highest price never affects a score.</p>

      <h2 className={H2}>Which dies we count</h2>
      <ul className={UL}>
        <li><strong>Round tube, inch sizes only.</strong> Square, hex, pipe, EMT and metric dies are left out, because not every maker sells them.</li>
        <li><strong>180° sets when the maker sells them.</strong> Sets that bend less aren&apos;t compared with sets that bend more.</li>
        <li><strong>The steel setup.</strong> Some dies can be set up for steel or for aluminum, at different prices. We price the steel one.</li>
        <li><strong>No thin-wall upgrades.</strong> Only a few makers sell them, so counting them wouldn&apos;t be an even comparison.</li>
      </ul>
      <p className="mt-2">Each review names the cheapest and the most expensive set we priced. If we haven&apos;t confirmed which set a price covers, it says so.</p>

      <h2 className={H2}>Where prices come from</h2>
      <p className="mt-2">
        We use the maker&apos;s own site. We use a store only when the maker doesn&apos;t show a price. We check prices weekly, and a person approves
        every change before it appears here. Each price on a review links to the page it came from.
      </p>

      <h2 className={H2}>See a wrong price?</h2>
      <p className="mt-2">
        Tell us on the <Link href="/about" className="underline">About page</Link>, with a link to the right one. Makers are welcome to do the same. Changes to
        our rules are listed in the <Link href="/scoring/changelog" className="underline">scoring changelog</Link>.
      </p>
    </main>
  );
}
