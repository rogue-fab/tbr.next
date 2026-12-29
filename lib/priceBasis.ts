// lib/priceBasis.ts
//
// What each price in a "complete setup" stands for: which parts the bender needs, which die set we
// priced, and what we left out. The rules are on /pricing. Numbers live in the product data; this file
// only explains them, so a price can change without touching it. Pure, safe on server and client.
import { IMPUTED_STAND_COST, isStandImputed, parseMoney } from "./systemPrice";

export type PartKey = "frame" | "die" | "hydraulic" | "stand";
export type PriceEnd = "Min" | "Max";
export type PriceLine = { key: PartKey; label: string; amount: number; required: boolean; /** Why a $0 part costs nothing. */ zero?: string };

type Basis = {
  /** Can't bend without it. The bender and a die set always count as required. */
  power: boolean; stand: boolean;
  noPower?: string; noStand?: string; noDie?: string;
  dieMin?: string; dieMax?: string;
  leftOut: string[];
};

const BY_HAND = "works by hand", INCLUDED = "included with the bender", UNKNOWN = "We haven't confirmed which size this price covers.";
const RF_OUT = [
  "square, hex, pipe, EMT, metric and combo dies",
  "roller pressure dies, which are for aluminum (we price the steel setup)",
  "thin-wall dies",
];
const RF_LOW = '1" round tube die, 2.5" radius, with a clamp block and one standard pressure die.';
const RF_2 = '2" round tube die, 6" radius, with a laser-indexed clamp block, two standard pressure dies (the steel setup) and a die spacer.';
const RF_STAND = "stands on its own built-in base";
const PT_OUT = ["90° dies", "square, pipe and metric dies"];
const JD_OUT = ["sets that bend less than 180°", "square, pipe and metric sets"];

const BASIS: Record<string, Basis> = {
  "roguefab-m601": { power: true, stand: false, noStand: RF_STAND, dieMin: RF_LOW, dieMax: '1.75" round tube die, 6" radius, with a laser-indexed clamp block, one standard pressure die (the steel setup) and a die spacer.', leftOut: RF_OUT },
  "roguefab-m605": { power: true, stand: false, noStand: RF_STAND, dieMin: RF_LOW, dieMax: RF_2, leftOut: RF_OUT },
  "roguefab-m625": { power: true, stand: false, noStand: RF_STAND, dieMin: RF_LOW, dieMax: RF_2, leftOut: RF_OUT },
  "jd2-model-32": { power: false, stand: true, noPower: BY_HAND, dieMin: '1/2" round tube set, 180°.', dieMax: '2-1/2" round tube set, 180°.', leftOut: JD_OUT },
  "jd2-model-4": { power: true, stand: true, dieMin: '1/2" round tube set, 180°.', dieMax: '2-1/2" round tube set, 180°.', leftOut: JD_OUT },
  "pro-tools-105hd": { power: false, stand: true, noPower: BY_HAND, dieMin: '1/2" round tube die, 180°.', dieMax: '2" round tube die, 7" radius, 180°.', leftOut: PT_OUT },
  "pro-tools-105-hydraulic": { power: true, stand: true, noPower: INCLUDED, dieMin: '1/2" round tube die, 180°.', dieMax: '2" round tube die, 7" radius, 180°.', leftOut: PT_OUT },
  "pro-tools-brute": { power: true, stand: true, noPower: INCLUDED, noStand: INCLUDED, dieMin: '3/4" round tube die, 180°.', dieMax: '2-1/2" round tube die, 7" radius, 180°.', leftOut: PT_OUT },
  "pro-tools-302-one-shot": { power: true, stand: false, noPower: INCLUDED, noStand: "no separate stand sold for it", dieMin: '1/2" round tube die.', dieMax: '2" round tube die, 6" radius.', leftOut: ["square, pipe and metric dies"] },
  "baileigh-rdb-250": { power: true, stand: true, noPower: INCLUDED, noStand: INCLUDED, dieMin: '3/4" or 1" round tube set, 3" radius, 180°. Both cost the same.', dieMax: UNKNOWN, leftOut: ["90° sets", "square and pipe sets"] },
  "baileigh-rdb-050": { power: false, stand: true, noPower: BY_HAND, noStand: INCLUDED, dieMin: '3/4" or 1" round tube set, 3" radius, 180°. Both cost the same.', dieMax: UNKNOWN, leftOut: ["90° sets", "square and pipe sets"] },
  "woodward-fab-wfb2": { power: false, stand: true, noPower: BY_HAND, dieMin: UNKNOWN, dieMax: UNKNOWN, leftOut: ["the 10% discount for buying the bender, stand and dies together"] },
  "jmr-tbm-250r-raceline": { power: false, stand: true, noPower: BY_HAND, dieMin: '1/2" round tube set, 3" radius, 180°.', dieMax: '2-1/2" round tube set, 8" radius, 180°.', leftOut: ["90° sets", "square and pipe sets", "blemished and overstock sets"] },
  "mittler-bros-2500": { power: true, stand: true, noPower: INCLUDED, noStand: INCLUDED, dieMin: "Round tube shoe set, 180°. Mittler charges one price for every inch size.", dieMax: "Round tube shoe set, 180°. Mittler charges one price for every inch size.", leftOut: ["square, pipe and metric shoe sets"] },
  "swag-offroad-rev2": { power: true, stand: true, dieMin: '1/2" round tube set, 3" radius, 180°.', dieMax: '2" round tube set, 8" radius, 180°.', leftOut: ["120° sets", "square and pipe sets"] },
  "affordable-bender": { power: false, stand: false, noPower: BY_HAND, noStand: "none listed by the maker", noDie: "a 1\" round tube set comes with the bender", leftOut: ["extra die sets"] },
  "eastwood-hydraulic-tube-bender": { power: true, stand: false, noPower: INCLUDED, noStand: "comes on its own wheels", dieMin: "The cheapest round tube die that bends at least 180°.", dieMax: '1.75" round tube die, 6" radius, 240°.', leftOut: ["120° dies"] },
};

const PARTS: [PartKey, string][] = [["frame", "Bender"], ["die", "Die set"], ["hydraulic", "Power"], ["stand", "Stand"]];

/** The sum behind the starting or highest price, one line per part. Adds up exactly like computeSystemPrice. */
export function priceLines(p: any, end: PriceEnd): PriceLine[] {
  const b = BASIS[String(p?.id)];
  const anyAt = PARTS.some(([k]) => parseMoney(p?.[`${k}Price${end}`]) != null);
  if (!anyAt) return [];
  return PARTS.map(([key, label]) => {
    const imputed = key === "stand" && isStandImputed(p);
    const amount = imputed ? IMPUTED_STAND_COST : parseMoney(p?.[`${key}Price${end}`]) ?? 0;
    const zero = amount === 0 && b ? { die: b.noDie, hydraulic: b.noPower, stand: b.noStand, frame: undefined }[key] : undefined;
    return {
      key, amount, label: imputed ? "Stand (not sold by the maker, so we add a set amount)" : label,
      required: key === "frame" || key === "die" || !!(key === "hydraulic" ? b?.power : b?.stand),
      ...(zero ? { zero } : {}),
    };
  });
}
export const lineTotal = (ls: { amount: number }[]) => Math.round(ls.reduce((t, l) => t + l.amount, 0) * 100) / 100;

export type DieBasis = { min: string | null; max: string | null; included: string | null; leftOut: string[] };

/**
 * Which die sets the prices stand for. `checked` holds the totals our price check read for exactly these sets;
 * when the live price isn't one of them, the description is held back instead of describing the wrong set.
 */
export function dieBasis(p: any, checked: Record<string, number[]>): DieBasis | null {
  const b = BASIS[String(p?.id)];
  if (!b) return null;
  const say = (k: "diePriceMin" | "diePriceMax", text?: string) => {
    const v = parseMoney(p?.[k]);
    return text && v != null && (checked[`${p.id}.${k}`] ?? []).some((c) => Math.abs(c - v) <= 1) ? text : null;
  };
  return { min: say("diePriceMin", b.dieMin), max: say("diePriceMax", b.dieMax), included: b.noDie ?? null, leftOut: b.leftOut };
}
/** What the two die prices are meant to cover, whether or not the numbers are right yet. For the admin tab. */
export const dieTarget = (id: string) => { const b = BASIS[id]; return b ? { diePriceMin: b.dieMin ?? null, diePriceMax: b.dieMax ?? null, leftOut: b.leftOut } : null; };
