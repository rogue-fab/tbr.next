// Which benders get a head-to-head page, and how a pair is compared.
import { MANDREL_KITS } from "./mandrelKit";
import { inches, usd, type ModelFacts } from "./modelFacts";
import { SCORING_CATEGORIES } from "./scoring";

/** Pairs people really weigh against each other. Two have no RogueFab in them on purpose. */
const PAIRS: [string, string][] = [
  ["jd2-model-32", "roguefab-m605"],
  ["jd2-model-32", "roguefab-m601"],
  ["jd2-model-4", "roguefab-m625"],
  ["jmr-tbm-250r-raceline", "roguefab-m601"],
  ["swag-offroad-rev2", "roguefab-m605"],
  ["baileigh-rdb-050", "roguefab-m625"],
  ["jd2-model-32", "jmr-tbm-250r-raceline"],
  ["jd2-model-32", "swag-offroad-rev2"],
];

export type Pair = { slug: string; a: ModelFacts; b: ModelFacts };

/** The pairs where both benders are live. */
export function livePairs(models: ModelFacts[]): Pair[] {
  const by = new Map(models.map((m) => [m.slug, m]));
  return PAIRS.flatMap(([x, y]) => {
    const a = by.get(x), b = by.get(y);
    return a && b ? [{ slug: `${x}-vs-${y}`, a, b }] : [];
  });
}

export type Row = { label: string; a: string; b: string; /** Who has the better figure. Null for a tie, or when it isn't a contest. */ win: "a" | "b" | null; /** Finishes "Pick it if". */ pick?: string };

const pts = (m: ModelFacts, key: string) => m.points[key]?.points ?? 0;
const row = (m: ModelFacts, key: string) => m.points[key]?.rows.join(", ") || "Not published";

export function compareRows({ a, b }: Pair): Row[] {
  const num = (label: string, x: number | null, y: number | null, show: (n: number) => string, pick: (other: string) => string): Row => {
    const win = x === y ? null : (x ?? 0) > (y ?? 0) ? "a" : "b";
    const other = win === "a" ? y : x;
    return { label, a: x == null ? "Not published" : show(x), b: y == null ? "Not published" : show(y), win, pick: win ? pick(other == null ? "" : show(other)) : undefined };
  };
  const cat = (label: string, key: string, pick: string, show = (m: ModelFacts) => row(m, key)): Row => {
    const win = pts(a, key) === pts(b, key) ? null : pts(a, key) > pts(b, key) ? "a" : "b";
    return { label, a: show(a), b: show(b), win, pick: win ? pick : undefined };
  };
  const count = (key: string) => (m: ModelFacts) => `${pts(m, key)} of ${m.points[key]?.max}`;
  const price = (m: ModelFacts) => (m.price == null ? "Not published" : `${usd(m.price)}${m.pending ? ", being corrected" : ""}`);
  const priceWin = a.pending || b.pending || a.price == null || b.price == null || a.price === b.price ? null : a.price < b.price ? "a" : "b";
  return [
    { label: "Starting price, ready to bend", a: price(a), b: price(b), win: priceWin, pick: priceWin ? "you want to spend less to get started" : undefined },
    { label: "Power", a: a.byHand ? "By hand" : "Hydraulic", b: b.byHand ? "By hand" : "Hydraulic", win: null },
    num("Largest round tube", a.od, b.od, inches, (o) => `you'll bend tube over ${o}`),
    num("Largest bend", a.angle, b.angle, (n) => `${n}°`, (o) => `you need bends past ${o}`),
    num("Thickest wall on 1-3/4\" DOM tube", a.wall, b.wall, (n) => (n >= 0.875 ? "Solid bar" : `${n.toFixed(3)}"`), (o) => (o ? `you bend walls thicker than ${o}` : "you want a published wall rating")),
    cat("Metals the maker lists", "wallThicknessCapability", "", (m) => m.points.wallThicknessCapability?.rows.at(-1) ?? "None"),
    cat("Kinds of dies offered", "dieSelectionShapes", "you'll need more than round tube dies", count("dieSelectionShapes")),
    cat("Mandrel", "mandrelCompatibility", "you want mandrel bending from the maker", (m) => row(m, "mandrelCompatibility") + (MANDREL_KITS[m.id] ? `, ${MANDREL_KITS[m.id]!.short}` : "")),
    cat("S-bends, straight tube between", "sBendCapability", "you need S-bends"),
    cat("Moving it around", "easeOfUseSetup", "", (m) => m.points.easeOfUseSetup?.rows[0] ?? "Not published"),
    cat("Upgrades you can add later", "upgradePathModularity", "you want to add to it later", count("upgradePathModularity")),
    cat("Warranty", "warrantySupport", "warranty matters most to you"),
    cat("Years in business", "yearsInBusiness", "you want the longer-running brand"),
    cat("Parts with a stated origin", "originDisclosure", "you want to know where the parts come from", (m) => `${pts(m, "originDisclosure")} of ${m.points.originDisclosure?.max} points`),
    { label: "USA claim (the maker's words)", a: a.usaClaim, b: b.usaClaim, win: null },
  ].map((r) => (r.pick === "" ? { ...r, win: null, pick: undefined } : r)) as Row[];
}

/** Both scores side by side, category by category. */
export const categoryRows = ({ a, b }: Pair) =>
  SCORING_CATEGORIES.map((c) => ({ key: c.key, name: c.name, max: c.maxPoints, a: pts(a, c.key), b: pts(b, c.key) }));
