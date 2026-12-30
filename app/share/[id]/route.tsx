// The picture shown when someone shares a link: drawn from live data, so it never needs a photo.
import { ImageResponse } from "next/og";
import { JOBS } from "../../../lib/bestFor";
import { livePairs } from "../../../lib/headToHead";
import { getModelFacts } from "../../../lib/modelFacts";

export const revalidate = 3600;

type Card = { title: string; line: string; score?: number };

async function cards(): Promise<Record<string, Card>> {
  const models = await getModelFacts();
  const out: Record<string, Card> = {
    site: { title: "Tube benders compared", line: `${models.length} machines. Every score, price and source shown.` },
  };
  for (const m of models) out[m.slug] = { title: m.name, line: "Specs, complete setup price and every source.", score: m.score };
  for (const { slug, a, b } of livePairs(models)) out[slug] = { title: `${a.name} vs ${b.name}`, line: `${a.score} against ${b.score}, out of 100. See who wins on what.` };
  for (const j of JOBS) out[j.slug] = { title: j.heading, line: `${models.filter(j.fits).length} of ${models.length} benders qualify.` };
  return out;
}

export async function generateStaticParams() {
  return Object.keys(await cards()).map((id) => ({ id }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const all = await cards();
  const { id } = await params;
  const card = Object.hasOwn(all, id) ? all[id] : undefined;
  if (!card) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0b2a35", color: "#eaf3f6" }}>
        <div style={{ display: "flex", fontSize: 34, color: "#ffcf33" }}>TubeBenderReviews</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", fontSize: card.title.length > 26 ? 72 : 88, lineHeight: 1.05 }}>{card.title}</div>
            <div style={{ display: "flex", marginTop: 28, fontSize: 36, color: "#a9c3cd" }}>{card.line}</div>
          </div>
          {card.score != null && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 230, height: 230, borderRadius: 20, background: "#ffcf33", color: "#0f2530" }}>
              <div style={{ display: "flex", fontSize: 120, lineHeight: 1 }}>{card.score}</div>
              <div style={{ display: "flex", fontSize: 34 }}>out of 100</div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#a9c3cd" }}>Published by Joseph Gambino, who owns RogueFab, one of the brands compared.</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
