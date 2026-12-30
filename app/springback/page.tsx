import { pageMeta } from "../../lib/pageMeta";
import Link from "next/link";
import ExtraVote from "../../components/ExtraVote";
import SpringDemos from "../../components/SpringDemos";

// Also a hidden extra: the gap in the bending animation links to #found, which shows the badge.
export const metadata = pageMeta({
  title: "Springback and Radial Spring",
  description:
    "Why a bent tube relaxes, what radial spring is, and what each tube bender maker says about it.",
  path: "/springback",
});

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

export default function SpringbackPage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-10">
      <p id="found" className="hidden scroll-mt-20 rounded-md bg-[var(--hb-accent)] px-3 py-1.5 text-sm font-bold text-[#0f2530] target:inline-block">You found a hidden extra.</p>
      <h1 className="mt-4 text-4xl font-bold leading-tight">Why a bent tube won&apos;t stay put</h1>
      <p className="mt-4 text-lg leading-relaxed">
        Bend a tube to 90°, let go, and you don&apos;t have 90° any more. Two things happened. The angle opened a few degrees: that&apos;s <strong>springback</strong>. The curve also got a little bigger: that&apos;s <strong>radial spring</strong>, and it leaves a gap between the tube and the die.
      </p>
      <SpringDemos />

      <h2 className={H2}>Springback: the angle opens</h2>
      <p className={P}>Bending stretches the outside of the tube and squeezes the inside. Most of that change is permanent, but some of it is elastic, like a spring. When the bender lets go, the elastic part relaxes and the bend opens up.</p>
      <p className={P}>The fix is to overbend. If your tube springs back 4°, bend to 94° to finish at 90°. Stronger metal usually springs back more. So does a larger bend radius.</p>

      <h2 className={H2}>Radial spring: the radius opens too</h2>
      <p className={P}>The curve itself also relaxes, so the finished bend has a slightly larger centerline radius (CLR) than the die that made it. This is radial spring, also called radial growth.</p>
      <p className={P}>Say the radius grows 3%. A 6&quot; die gives you a bend of about 6.18&quot;. That&apos;s easy to miss on one bend, but it can move a hole, a coped joint or the far end of a part with several bends. Measure a test bend and use that radius in your layout.</p>
      <p className={P}>The home page drawing uses 6% for the angle and 3% for the radius. Those are our numbers for show. Your tube will differ.</p>

      <h2 className={H2}>What each maker says</h2>
      <p className={P}>Nearly everyone covers the angle. Only JD2 and Pro-Tools mention radial spring, in their own words, on the pages we read, and neither gives a percentage. JD2&apos;s 1/8&quot; allowance would be about 2% if all of it came from the radius. That percentage is our math, not JD2&apos;s claim.</p>
      <ul className="mt-5 divide-y divide-slate-500/30 border-y border-slate-500/30">
        {MAKERS.map((m) => (
          <li key={m.name} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[9rem_1fr]">
            <h3 className="font-bold">{m.name}</h3>
            <div className="space-y-1 text-sm leading-relaxed">
              <p><strong>Angle:</strong> {m.angle}</p>
              <p><strong>Radial spring:</strong> {m.radius ?? "Not mentioned that we found."}</p>
              {m.links.length > 0 && <p>{m.links.map(([t, u], i) => <span key={u}>{i > 0 && " · "}<a href={u} target="_blank" rel="noopener noreferrer" className={A}>{t}</a></span>)}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">Checked December 2026. RogueFab is owned by this site&apos;s founder. Know of a page we missed? <Link href="/about" className={A}>Tell us</Link>.</p>

      <h2 className={H2}>Does this affect the scores?</h2>
      <p className={P}>The amount of springback or radial spring earns no points and costs none. It depends mostly on your tube and the radius, so it wouldn&apos;t be a fair way to rank benders.</p>
      <p className={P}>One related thing does count: a maker earns 1 point out of 100 for publishing an overbend number or steps to measure springback. See <Link href="/scoring" className={A}>how scoring works</Link>.</p>

      <h2 className={H2}>There&apos;s more where this came from</h2>
      <p className={P}>We like hiding small, nerdy details around the site. This page is one of them: on the <Link href="/" className={A}>home page</Link>, bend the tube, let go, and look for the gap at the die. We&apos;ll add more if people enjoy them.</p>

      <ExtraVote item="springback" />
      <p className="mt-8"><Link href="/" className={A}>Back to the benders</Link></p>
    </main>
  );
}
