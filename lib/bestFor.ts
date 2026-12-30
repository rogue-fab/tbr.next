// The "best for" pages: one published test per job, applied to every bender alike, ranked by the normal score.
import { inches, type ModelFacts } from "./modelFacts";

export type Job = {
  slug: string; title: string; heading: string; description: string; short: string;
  intro: string;
  /** The test, in plain words. */
  rule: string;
  fits: (m: ModelFacts) => boolean;
  /** Can't be judged until a known price mistake is fixed. */
  unsure?: (m: ModelFacts) => boolean;
  /** Why a bender isn't listed. */
  why: (m: ModelFacts) => string;
  /** The figure that matters for this job. */
  column: string; figure: (m: ModelFacts) => string;
  /** Said when no RogueFab bender qualifies. */
  noRogueFab?: string;
  notes: string[];
};

const wall = (m: ModelFacts) => (m.wall == null ? "not published" : m.wall >= 0.875 ? "solid bar" : `${m.wall.toFixed(3)}"`);

export const JOBS: Job[] = [
  {
    slug: "roll-cage-tube-benders", short: "Roll cages",
    title: "Best Tube Benders for Roll Cages (1-3/4\" x 0.120\" DOM)", heading: "Best tube benders for roll cages",
    description: "Every tube bender whose maker publishes a rating for 1-3/4\" x 0.120\" DOM tube or more, ranked by score with complete setup prices.",
    intro: "1-3/4\" DOM steel tube with a 0.120\" wall is a common roll cage size. These are the benders whose makers publish a rating that covers it.",
    rule: "The maker lists 1-3/4\" round tube or larger, and at least a 0.120\" wall at that size.",
    fits: (m) => (m.od ?? 0) >= 1.75 && (m.wall ?? 0) >= 0.12,
    why: (m) => ((m.od ?? 0) < 1.75 ? `stops at ${m.od ? inches(m.od) : "an unpublished size"}` : m.wall == null ? "no wall rating published for 1-3/4\" DOM" : `rated for a ${wall(m)} wall`),
    column: "Thickest wall", figure: wall,
    notes: ["Your series sets the tube size and wall for your car. Check its rule book before you buy tube or a die.", "A rating published for a larger tube counts here too, because a smaller tube takes less force to bend."],
  },
  {
    slug: "tube-benders-under-1500", short: "Under $1,500",
    title: "Best Tube Benders Under $1,500, Ready to Bend", heading: "Best tube benders under $1,500",
    description: "Tube benders you can start bending with for under $1,500, counting the bender, a die set, power and a stand if it needs one.",
    intro: "Plenty of benders look cheap until you add a die, a pump and a stand. These come in under $1,500 with everything you need for a first bend.",
    rule: "The bender, its least expensive round tube die set, power and any stand it needs add up to $1,500 or less at regular prices.",
    fits: (m) => m.price != null && m.price <= 1500 && !m.pending,
    unsure: (m) => m.pending && m.price != null && m.price <= 2500,
    why: (m) => (m.price == null ? "no price published" : "costs more than $1,500 to get started"),
    column: "Largest tube", figure: (m) => (m.od ? inches(m.od) : "not published"),
    notes: ["The least expensive die set is often a small size, such as 1/2\" or 1\". A die for the tube you want can cost more.", "Sale prices don't count."],
  },
  {
    slug: "2-1-2-inch-tube-benders", short: "2-1/2\" tube",
    title: "Best Tube Benders for 2-1/2\" Tube", heading: "Best tube benders for 2-1/2\" tube",
    description: "Tube benders with a published rating for 2-1/2\" round tube, ranked by score, with complete setup prices.",
    intro: "Many benders stop at 2\". These have a published rating for 2-1/2\" round tube.",
    rule: "The maker lists 2-1/2\" round tube or larger, with a die you can buy.",
    fits: (m) => (m.od ?? 0) >= 2.5,
    why: (m) => (m.od ? `stops at ${inches(m.od)}` : "no largest size published"),
    column: "Largest bend", figure: (m) => (m.angle ? `${m.angle}°` : "not published"),
    noRogueFab: "No RogueFab bender makes this list. None of them is rated for round tube over 2\".",
    notes: ["The starting price uses the least expensive die. A 2-1/2\" die set costs more, so open the review and look at the highest price too."],
  },
  {
    slug: "manual-tube-benders", short: "Manual benders",
    title: "Best Manual Tube Benders (No Pump Needed)", heading: "Best manual tube benders",
    description: "Tube benders that work by hand, with no pump or ram to buy, ranked by score with complete setup prices.",
    intro: "No pump, no ram, no hoses. These bend by hand as sold.",
    rule: "It bends without hydraulic power, so power isn't part of the price of a working setup.",
    fits: (m) => m.byHand,
    why: () => "needs hydraulic power",
    column: "Largest tube", figure: (m) => (m.od ? inches(m.od) : "not published"),
    noRogueFab: "No RogueFab bender makes this list. All of them need a hydraulic ram.",
    notes: ["Several of these can take hydraulics later. The review lists the upgrades each maker sells.", "The largest tube is the maker's rating. It doesn't tell you how hard the pull is."],
  },
  {
    slug: "made-in-usa-tube-benders", short: "Made in USA claims",
    title: "Tube Benders With a Flat \"Made in USA\" Claim", heading: "Tube benders sold as “Made in USA”",
    description: "Which tube bender makers say \"Made in USA\" with no exceptions, and which make a softer claim. Quoted and linked, not inspected.",
    intro: "These makers say “Made in USA” about these benders, with no exceptions.",
    rule: "The maker's own words are a flat “Made in USA” for this bender. “Assembled in USA”, “American made” and similar wording is a softer claim, so it isn't on this list.",
    fits: (m) => m.flatUsaClaim,
    why: (m) => (/qualified/.test(m.usaClaim) ? "makes a softer or qualified USA claim" : "no USA claim found"),
    column: "The claim", figure: () => "Made in USA",
    noRogueFab: "No RogueFab bender makes this list. RogueFab's USA claim is qualified, because its hydraulic options use imported cylinders.",
    notes: ["We report what makers say. We haven't inspected any factory. Each review quotes the wording and links to it."],
  },
];
