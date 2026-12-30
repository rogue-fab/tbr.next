// The facts used by the head-to-head and "best for" pages. Everything comes from the live product data and
// the live score, so these pages can't say something a review doesn't.
import { getAllTubeBendersWithOverlay } from "./catalogOverlay";
import { selectPublicModels } from "./completeness";
import { slugForProduct, titleOf } from "./ids";
import { classifyOrigin, formatOriginLabel } from "./originDisplay";
import { getFieldsBeingCorrected } from "./priceAuditRepo";
import { priceLines, type PriceLine } from "./priceBasis";
import { getProductScore } from "./scoring";
import { SCORING_RULES } from "./scoringRules";
import { computeSystemPrice } from "./systemPrice";

export type ModelFacts = {
  id: string; slug: string; name: string; brand: string; score: number;
  /** Starting price of a complete setup. `pending` = part of it is known to be wrong and is being corrected. */
  price: number | null; pending: boolean; priceParts: PriceLine[];
  od: number | null; angle: number | null; wall: number | null;
  byHand: boolean;
  usaClaim: string; flatUsaClaim: boolean;
  points: Record<string, { points: number; max: number; name: string; /** The rows of the points table it earned. */ rows: string[] }>;
};

/** First number in a value such as `2.375"`, `.134"` or `180°`. */
export function firstNumber(v: unknown): number | null {
  const m = String(v ?? "").match(/\d*\.?\d+/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function getModelFacts(): Promise<ModelFacts[]> {
  const models = selectPublicModels((await getAllTubeBendersWithOverlay()) as any[]).visible;
  const facts = await Promise.all(models.map(async (p): Promise<ModelFacts> => {
    const s = getProductScore(p);
    const points: ModelFacts["points"] = {};
    for (const b of s.breakdown ?? []) {
      if (!b.key || !b.maxPoints) continue;
      const earned = new Set(b.earned ?? []);
      points[b.key] = { points: b.points, max: b.maxPoints, name: b.criteria, rows: (SCORING_RULES[b.key]?.parts ?? []).flatMap((x) => x.rows).filter((r) => earned.has(r.id)).map((r) => r.label) };
    }
    const parts = priceLines(p, "Min");
    // Published only for a smaller tube: it says nothing about 1-3/4", same rule as the score.
    const wallAt = firstNumber(p.wallThicknessPublishedAtOD);
    return {
      id: p.id, slug: slugForProduct(p), name: titleOf(p), brand: String(p.brand ?? ""), score: s.total ?? 0,
      price: computeSystemPrice(p).min, pending: (await getFieldsBeingCorrected(p)).some((f) => f.endsWith("Min") || f === "standStatus"), priceParts: parts,
      od: firstNumber(p.maxCapacity), angle: firstNumber(p.maxBendAngle ?? p.bendAngle), wall: wallAt != null && wallAt < 1.75 ? null : firstNumber(p.wallThicknessCapacity),
      byHand: !parts.some((l) => l.key === "hydraulic" && l.required),
      usaClaim: formatOriginLabel(p.usaClaim), flatUsaClaim: classifyOrigin(p.usaClaim).qualifier === "maker's claim",
      points,
    };
  }));
  return facts.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const FRACTIONS: [number, string][] = [[0.125, "1/8"], [0.25, "1/4"], [0.375, "3/8"], [0.5, "1/2"], [0.625, "5/8"], [0.75, "3/4"], [0.875, "7/8"]];
/** 2.375 becomes 2-3/8". */
export function inches(n: number): string {
  const whole = Math.floor(n), rest = n - whole;
  if (rest < 0.001) return `${whole}"`;
  const f = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.001);
  return f ? `${whole ? `${whole}-` : ""}${f[1]}"` : `${Number(n.toFixed(3))}"`;
}
