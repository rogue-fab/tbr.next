// lib/priceMath.ts
//
// Price MATH problems: the parts we add up (frame + dies + power + stand) don't describe one real,
// complete machine, so the total and the score are wrong even when every single price is right.
// This is a different thing from a maker changing a price (lib/priceAudit.ts). Pure logic only.
import { money, parsePrice, PRICE_KEYS } from "./priceAudit";
import { computeSystemPrice, IMPUTED_STAND_COST, isStandImputed } from "./systemPrice";

export type MathKind = "double" | "extra" | "missing" | "other-seller" | "discount" | "order";
export type FixField = (typeof PRICE_KEYS)[number] | "standStatus";

export type MathProblem = {
  id: string;
  productId: string;
  kind: MathKind;
  title: string;
  why: string;
  links: { label: string; url: string }[];
  foundAt: string;
  /** Corrected values. Missing when there's no single right number. */
  fix?: { [K in FixField]?: { value: string; note: string; url: string } };
  /** Values of the fixed fields when this was found; a later edit makes the fix unsafe to apply. */
  basis?: { [K in FixField]?: string };
  /** Fields involved when there is no fix. */
  fields?: FixField[];
};
export type PriceMath = { updatedAt: string; problems: MathProblem[] };

export type MathLine = { label: string; amount: number; wrong: boolean };
export type MathSum = { end: "lowest" | "highest"; now: MathLine[]; nowTotal: number; fixed: MathLine[] | null; fixedTotal: number | null };

const s = (v: unknown) => String(v ?? "").trim();
const sameValue = (a: unknown, b: unknown) => {
  const x = parsePrice(a), y = parsePrice(b);
  return x != null && y != null ? x === y : s(a) === s(b);
};

export const problemFields = (m: MathProblem): FixField[] => (m.fix ? (Object.keys(m.fix) as FixField[]) : m.fields ?? []);
export const isFixed = (m: MathProblem, p: any) => !!m.fix && Object.entries(m.fix).every(([k, f]) => sameValue(p?.[k], f!.value));
export const isEdited = (m: MathProblem, p: any) => !!m.fix && Object.entries(m.basis ?? {}).some(([k, v]) => !sameValue(p?.[k], v));
export const withFix = (m: MathProblem, p: any) => ({ ...p, ...Object.fromEntries(Object.entries(m.fix ?? {}).map(([k, f]) => [k, f!.value])) });

const PARTS = [["Frame", "frame"], ["Dies", "die"], ["Power", "hydraulic"], ["Stand", "stand"]] as const;

function lines(p: any, end: "Min" | "Max"): MathLine[] {
  return PARTS.map(([label, k]) => ({
    label,
    amount: k === "stand" && isStandImputed(p) ? IMPUTED_STAND_COST : parsePrice(p?.[`${k}Price${end}`]) ?? 0,
    wrong: false,
  }));
}

/** The sums behind the starting and highest price, today and with the fix. Only the ends the fix changes. */
export function mathSums(m: MathProblem, p: any): MathSum[] {
  const after = m.fix ? withFix(m, p) : null;
  const touched = problemFields(m);
  return (["Min", "Max"] as const).flatMap((end) => {
    const now = lines(p, end), fixed = after ? lines(after, end) : null;
    const total = (x: any) => (end === "Min" ? computeSystemPrice(x).min : computeSystemPrice(x).max) ?? 0;
    // Under $1 is only dropped cents.
    const differs = fixed ? fixed.some((l, i) => Math.abs(l.amount - now[i].amount) > 1) : touched.some((f) => f.endsWith(end));
    if (!differs) return [];
    now.forEach((l, i) => { l.wrong = fixed ? l.amount !== fixed[i].amount : false; });
    return [{ end: end === "Min" ? "lowest" as const : "highest" as const, now, nowTotal: total(p), fixed, fixedTotal: after ? total(after) : null }];
  });
}

/** Rules that need no web page: they run on the live prices every time the tab opens. */
export function autoProblems(p: any, known: MathProblem[]): MathProblem[] {
  const covered = new Set(known.filter((m) => m.productId === p.id).flatMap(problemFields));
  const out: MathProblem[] = [];
  const add = (field: FixField, id: string, kind: MathKind, title: string, why: string) => {
    if (covered.has(field)) return;
    const url = s(p[`${field}Source1`]);
    out.push({ id: `auto-${p.id}-${id}`, productId: p.id, kind, title, why, fields: [field], foundAt: "", links: /^https?:\/\//.test(url) ? [{ label: "Page we cite", url }] : [] });
  };
  const power = s(p.powerType).toLowerCase(), hyd = parsePrice(p.hydraulicPriceMin);
  if (power.includes("manual") && hyd != null && hyd > 0) {
    add("hydraulicPriceMin", `manual-${hyd}`, "extra", "Power is counted on a bender that works by hand", `This bender is listed as manual, but its lowest total includes ${money(hyd)} for power.`);
  }
  if (power && !power.includes("manual") && hyd == null && !/includ|standard|not sold separately/i.test(`${s(p.hydraulicPriceMin)} ${s(p.hydraulicPriceMinNotes)}`)) {
    add("hydraulicPriceMin", "nopower", "missing", "No power price, and nothing says it's included", "This bender can't run by hand, so the lowest total may be missing the ram or pump.");
  }
  if (!s(p.standStatus) && /must be sourced|not available from/i.test(s(p.standPriceMinNotes))) {
    add("standStatus", "nostand", "missing", "A stand is needed but isn't in the total", `Our rule adds $${IMPUTED_STAND_COST} when a maker doesn't sell the stand a machine needs. It isn't switched on here.`);
  }
  for (const [label, k] of PARTS) {
    const lo = parsePrice(p[`${k}PriceMin`]), hi = parsePrice(p[`${k}PriceMax`]);
    if (lo != null && hi != null && hi > 0 && lo > hi) add(`${k}PriceMax` as FixField, `${k}-order-${lo}-${hi}`, "order", `${label}: the lowest price is above the highest`, `The lowest is ${money(lo)} and the highest is ${money(hi)}.`);
  }
  return out;
}

export const mathKey = (id: string) => `math:${id}`;
