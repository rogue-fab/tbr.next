import type { Metadata } from "next";
import Link from "next/link";
import ExtraVote from "../../components/ExtraVote";

// A hidden extra: reached from the gap in the bending animation. Not in the menu, sitemap or search results.
export const metadata: Metadata = {
  title: "Springback and Radial Growth | TubeBenderReviews",
  description: "Why a bent tube relaxes, why its radius grows, and what each tube bender maker says about it.",
  robots: { index: false, follow: true },
};

const H2 = "mt-10 text-2xl font-semibold";
const P = "mt-3 leading-relaxed";
const A = "underline underline-offset-2";

type Maker = { name: string; angle: string; radius: string | null; links: [string, string][] };
const MAKERS: Maker[] = [
  { name: "JD2", angle: "Usually 2–8°. One worked example uses 3–4°.", radius: "Says the tube springs out to a larger radius than the die. Its layout example allows 1/8\" for springback on a 6½\" radius.", links: [["Model 4 manual, p. 10–16", "https://support.jd2.com/MiscDown/dl/M4BDirections.pdf"], ["Model 32 manual, p. 10–14", "https://support.jd2.com/MiscDown/dl/M32BDirections.pdf"]] },
  { name: "Pro-Tools", angle: "Test every batch. Its example is 7°.", radius: "Says the finished radius is slightly larger than the one marked on the die, and calls it \"achieved CLR\". No number.", links: [["Bending basics", "https://pro-tools.com/pages/tube-and-pipe-bending-basics"]] },
  { name: "JMR", angle: "A chart by metal: 2–4° for DOM, 2–5° for HREW, 4–7° for 4130, 6–10° or more for stainless.", radius: null, links: [["Springback chart", "https://www.jmrmfg.com/pages/tube-bending-springback-chart"]] },
  { name: "RogueFab", angle: "Steps to measure it. Its example is 3.5° on a 90° bend.", radius: null, links: [["Bending 101", "https://www.roguefab.com/bending-101/"]] },
  { name: "Mittler Bros", angle: "Test a sample first. Its example is 3° on a 90° bend.", radius: null, links: [["2500 manual, p. 9", "https://www.mittlerbros.com/media/pdffile/2500_Hyd_180_Deg_Tube_Bender_Manual_REV_7_02-10-2012.pdf"]] },
  { name: "Baileigh", angle: "Make sample bends, then type the overbend into the machine. No number.", radius: null, links: [["RDB-050 manual", "https://assets.jpwindustries.com/m/381b1641d713f16c/original/RDB_050_02_2021_pdf.pdf"], ["RDB-250 manual, p. 19", "https://assets.jpwindustries.com/m/49c1687f62cc651f/original/RDB_250_09_2019_pdf.pdf"]] },
  { name: "Eastwood", angle: "Push several degrees past, by trial and error. No number.", radius: null, links: [["Manual, p. 10", "https://www.eastwood.com/images/library/22199Q.pdf"]] },
  { name: "SWAG, Woodward Fab, Affordable Bender", angle: "We found nothing published.", radius: null, links: [] },
];

/** Same die, before and after. The gap is drawn bigger than life. */
function GapDrawing() {
  // r = bend radius, a = angle, off = sideways from the tube's center (plus is outside)
  const line = (r: number, a: number, off = 0) => {
    const t = (a * Math.PI) / 180, cy = 80 + r, q = r + off, x = 210 + q * Math.sin(t), y = cy - q * Math.cos(t);
    return `M 20 ${cy - q} L 210 ${cy - q} A ${q} ${q} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} L ${(x + 110 * Math.cos(t)).toFixed(1)} ${(y + 110 * Math.sin(t)).toFixed(1)}`;
  };
  return (
    <svg viewBox="0 0 560 390" role="img" aria-label="A bend held on the die, and the same bend after release with a smaller angle and a larger radius" className="mt-6 w-full max-w-xl rounded-lg bg-orange-500">
      <circle cx="210" cy="230" r="130" fill="#292524" /><circle cx="210" cy="230" r="9" fill="#a8a29e" />
      <path d={line(172, 84)} fill="none" stroke="#1c1917" strokeWidth="41" /><path d={line(172, 84)} fill="none" stroke="#e7e5e4" strokeWidth="36" />
      {[-19, 19].map((off) => <path key={off} d={line(150, 96, off)} fill="none" stroke="#1c1917" strokeWidth="3" strokeDasharray="8 7" />)}
      <g fill="#1c1917" fontSize="18"><text x="418" y="150" fontWeight="700">Solid:</text><text x="418" y="172">after release</text><text x="418" y="222" fontWeight="700">Dashed:</text><text x="418" y="244">held on the die</text></g>
      <text x="210" y="200" fill="#fff" fontSize="18" fontWeight="700" textAnchor="middle">Die</text>
    </svg>
  );
}

export default function SpringbackPage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-10">
      <p className="inline-block rounded-md bg-orange-500 px-3 py-1.5 text-sm font-bold text-stone-900">You found a hidden extra.</p>
      <h1 className="mt-4 text-4xl font-bold leading-tight">Why a bent tube won&apos;t stay put</h1>
      <p className="mt-4 text-lg leading-relaxed">
        Bend a tube to 90°, let go, and you don&apos;t have 90° any more. The angle opens a few degrees, and the radius gets a little bigger. That sliver of daylight you found next to the die is the second part.
      </p>
      <GapDrawing />
      <p className="mt-2 text-sm text-muted-foreground">The gap is drawn larger than real life so you can see it.</p>

      <h2 className={H2}>Springback: the angle opens</h2>
      <p className={P}>Bending stretches the outside of the tube and squeezes the inside. Most of that change is permanent, but some of it is elastic, like a spring. When the bender lets go, the elastic part relaxes and the bend opens up.</p>
      <p className={P}>The fix is to overbend. If your tube springs back 4°, bend to 94° to finish at 90°. Stronger metal usually springs back more. So does a larger bend radius.</p>

      <h2 className={H2}>Radial growth: the radius opens too</h2>
      <p className={P}>The curve itself also relaxes, so the finished bend has a slightly larger centerline radius (CLR) than the die that made it. Fabricators call this radial growth.</p>
      <p className={P}>Say the radius grows 3%. A 6&quot; die gives you a bend of about 6.18&quot;. That&apos;s easy to miss on one bend, but it can move a hole, a coped joint or the far end of a part with several bends. Measure a test bend and use that radius in your layout.</p>
      <p className={P}>The home page drawing uses 6% for the angle and 3% for the radius. Those are our numbers for show. Your tube will differ.</p>

      <h2 className={H2}>What each maker says</h2>
      <p className={P}>Nearly everyone covers the angle. Only JD2 and Pro-Tools mention the radius on the pages we read, and neither gives a percentage. JD2&apos;s 1/8&quot; allowance would be about 2% if all of it came from the radius. That percentage is our math, not JD2&apos;s claim.</p>
      <ul className="mt-5 divide-y divide-stone-500/30 border-y border-stone-500/30">
        {MAKERS.map((m) => (
          <li key={m.name} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[9rem_1fr]">
            <h3 className="font-bold">{m.name}</h3>
            <div className="space-y-1 text-sm leading-relaxed">
              <p><strong>Angle:</strong> {m.angle}</p>
              <p><strong>Radius:</strong> {m.radius ?? "Not mentioned that we found."}</p>
              {m.links.length > 0 && <p>{m.links.map(([t, u], i) => <span key={u}>{i > 0 && " · "}<a href={u} target="_blank" rel="noopener noreferrer" className={A}>{t}</a></span>)}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">Checked December 2026. RogueFab is owned by this site&apos;s founder. Know of a page we missed? <Link href="/about" className={A}>Tell us</Link>.</p>

      <h2 className={H2}>Does this affect the scores?</h2>
      <p className={P}>How much a tube springs back or grows earns no points and costs none. It depends mostly on your tube and the radius, so it wouldn&apos;t be a fair way to rank benders.</p>
      <p className={P}>One related thing does count: a maker earns 1 point out of 100 for publishing an overbend number or steps to measure springback. See <Link href="/scoring" className={A}>how scoring works</Link>.</p>

      <h2 className={H2}>There&apos;s more where this came from</h2>
      <p className={P}>We like hiding small, nerdy details like this around the site, and you just found the first one. We&apos;ll add more if people enjoy them.</p>

      <ExtraVote item="springback" />
      <p className="mt-8"><Link href="/" className={A}>Back to the benders</Link></p>
    </main>
  );
}
