import { SCORING_CATEGORIES, getProductScore } from "./scoring";

export type PointsLost = { key: string; name: string; points: number; max: number; why: string };

/** Where a bender gives up points, biggest loss first. Comes from the live score, so it can't go stale. */
export function pointsLost(product: any): PointsLost[] {
  return (getProductScore(product).breakdown ?? [])
    .filter((b) => b.points < b.maxPoints)
    .map((b) => ({ key: b.key ?? b.criteria, name: SCORING_CATEGORIES.find((c) => c.key === b.key)?.name ?? b.criteria, points: b.points, max: b.maxPoints, why: b.reasoning ?? "" }))
    .sort((a, b) => b.max - b.points - (a.max - a.points));
}
