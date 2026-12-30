// lib/scoringRules.ts
//
// The published points tables: one copy, shown on /scoring and on every review.
// Points here MUST match lib/scoringEngine.ts. The engine returns the ids of the
// rows a machine earned (`earned`), and the points on those rows add up to its score.

export type RuleRow = { id: string; label: string; points: number; note?: string };
export type RulePart = {
  title: string;
  max: number;
  /** tiers = the one row that fits counts. checklist = every row that fits counts. */
  kind: "tiers" | "checklist";
  /** Heading of the left column. */
  column: string;
  rows: RuleRow[];
};
export type CategoryRules = { summary: string; parts: RulePart[]; notes?: string[] };

export const SCORING_RULES: Record<string, CategoryRules> = {
  valueForMoney: {
    summary: "How much the bender can do for every $1,000 it costs.",
    parts: [
      {
        title: "Value",
        max: 16,
        kind: "tiers",
        column: "Capability points per $1,000",
        rows: [
          { id: "value-30", label: "30 or more", points: 16 },
          { id: "value-25", label: "25 to 29.9", points: 14 },
          { id: "value-20", label: "20 to 24.9", points: 11 },
          { id: "value-15", label: "15 to 19.9", points: 9 },
          { id: "value-12", label: "12 to 14.9", points: 6 },
          { id: "value-9", label: "9 to 11.9", points: 4 },
          { id: "value-6", label: "6 to 8.9", points: 2 },
          { id: "value-low", label: "Less than 6", points: 1 },
          { id: "value-none", label: "No published price", points: 0 },
        ],
      },
    ],
    notes: [
      "Capability points are the points earned in 10 other categories, 71 at most: ease of use, diameter, bend angle, wall and materials, dies, upgrades, mandrel, S-bends, single source and warranty.",
      "The price is the starting price of a complete setup: bender, dies, power, and a stand if it needs one.",
      "If a bender needs a stand and the maker doesn't sell one, we add $200 to its price.",
    ],
  },
  easeOfUseSetup: {
    summary: "How easy it is to move, and how much help the maker gives you to use it.",
    parts: [
      {
        title: "Moving it around",
        max: 3,
        kind: "tiers",
        column: "How it moves",
        rows: [
          { id: "move-rolling", label: "Comes on wheels", points: 3 },
          { id: "move-option", label: "Portable, with wheels as an option", points: 2 },
          { id: "move-portable", label: "Portable", points: 1 },
          { id: "move-fixed", label: "Bolts down, or not stated", points: 0 },
        ],
      },
      {
        title: "Help and features",
        max: 7,
        kind: "checklist",
        column: "What we look for",
        rows: [
          { id: "ease-manual", label: "Manual you can read online", points: 1, note: "A printed one in the box doesn't count, because we can't check it." },
          { id: "ease-instructions", label: "Instructions on the machine", points: 1 },
          { id: "ease-angle", label: "Built-in bend angle scale", points: 1, note: "A loose magnetic angle cube doesn't count." },
          { id: "ease-springback", label: "Help with springback", points: 1, note: "An overbend number, or steps to measure it. “Expect some springback” doesn't count." },
          { id: "ease-rotation", label: "Rotation aid", points: 1, note: "An indexer, or a gauge that clamps on. A magnet on the tube doesn't count." },
          { id: "ease-dies", label: "Quick die change", points: 1 },
          { id: "ease-video", label: "Maker's own video for this model", points: 1 },
        ],
      },
    ],
  },
  maxDiameterRadius: {
    summary: "The biggest round tube it bends with dies you can buy.",
    parts: [
      {
        title: "Largest round tube",
        max: 14,
        kind: "tiers",
        column: "Outside diameter",
        rows: [
          { id: "od-2.5", label: "2-1/2\" or larger", points: 14 },
          { id: "od-2.375", label: "2-3/8\"", points: 12 },
          { id: "od-2.25", label: "2-1/4\"", points: 11 },
          { id: "od-2", label: "2\"", points: 9 },
          { id: "od-1.75", label: "1-3/4\"", points: 6 },
          { id: "od-1.5", label: "1-1/2\"", points: 4 },
          { id: "od-small", label: "Smaller than 1-1/2\"", points: 2 },
          { id: "od-none", label: "Not published", points: 0 },
        ],
      },
    ],
    notes: ["A size between two rows gets the lower row's points.", "Bend radius isn't scored."],
  },
  bendAngleCapability: {
    summary: "The biggest bend it can make, no matter how many strokes that takes.",
    parts: [
      {
        title: "Largest bend",
        max: 9,
        kind: "tiers",
        column: "Bend angle",
        rows: [
          { id: "angle-190", label: "190° or more", points: 9 },
          { id: "angle-180", label: "180° to 189°", points: 7 },
          { id: "angle-120", label: "120° to 179°", points: 4 },
          { id: "angle-small", label: "Less than 120°", points: 2 },
          { id: "angle-none", label: "Not published", points: 0 },
        ],
      },
    ],
  },
  wallThicknessCapability: {
    summary: "How thick a tube it can bend, and which metals the maker says it can handle.",
    parts: [
      {
        title: "Wall thickness",
        max: 6,
        kind: "tiers",
        column: "Thickest wall on 1-3/4\" DOM steel tube",
        rows: [
          { id: "wall-0.875", label: "0.875\" (solid bar)", points: 6 },
          { id: "wall-0.25", label: "0.250\" or thicker", points: 5 },
          { id: "wall-0.188", label: "0.188\" to 0.249\"", points: 4 },
          { id: "wall-0.156", label: "0.156\" to 0.187\"", points: 3 },
          { id: "wall-0.12", label: "0.120\" to 0.155\"", points: 2 },
          { id: "wall-0.095", label: "0.095\" to 0.119\"", points: 1 },
          { id: "wall-none", label: "Thinner, or not published", points: 0 },
        ],
      },
      {
        title: "Metals",
        max: 4,
        kind: "tiers",
        column: "Metals the maker lists",
        rows: [
          { id: "metal-7", label: "All 7", points: 4 },
          { id: "metal-5", label: "5 or 6", points: 3 },
          { id: "metal-3", label: "3 or 4", points: 2 },
          { id: "metal-1", label: "1 or 2", points: 1 },
          { id: "metal-0", label: "None listed", points: 0 },
        ],
      },
    ],
    notes: [
      "The 7 metals are steel, stainless, 4130 chromoly, aluminum, titanium, copper and brass (or bronze).",
      "If the maker only gives a wall for a larger tube, we use that same wall for 1-3/4\", because a smaller tube takes less force. We never use a figure from a smaller tube.",
    ],
  },
  dieSelectionShapes: {
    summary: "How many kinds of dies the maker says fit this bender.",
    parts: [
      {
        title: "Die types",
        max: 8,
        kind: "checklist",
        column: "Dies available for",
        rows: [
          { id: "die-round", label: "Round tube", points: 1 },
          { id: "die-pipe", label: "Pipe", points: 1 },
          { id: "die-square", label: "Square tube", points: 1 },
          { id: "die-emt", label: "EMT conduit", points: 1 },
          { id: "die-metric-round", label: "Metric round tube", points: 1 },
          { id: "die-metric-square", label: "Metric square or rectangular tube", points: 1 },
          { id: "die-plastic", label: "Plastic or urethane pressure dies", points: 1 },
          { id: "die-other", label: "Another shape, such as hex", points: 1 },
        ],
      },
    ],
  },
  yearsInBusiness: {
    summary: "How long the brand has been in business.",
    parts: [
      {
        title: "Years in business",
        max: 3,
        kind: "tiers",
        column: "Years",
        rows: [
          { id: "years-25", label: "25 or more", points: 3 },
          { id: "years-10", label: "10 to 24", points: 2 },
          { id: "years-1", label: "Less than 10", points: 1 },
          { id: "years-none", label: "Not published", points: 0 },
        ],
      },
    ],
  },
  upgradePathModularity: {
    summary: "What you can add later from the maker.",
    parts: [
      {
        title: "Upgrades",
        max: 8,
        kind: "checklist",
        column: "Upgrade",
        rows: [
          { id: "up-power", label: "Power upgrade", points: 1 },
          { id: "up-length", label: "Length stop", points: 1 },
          { id: "up-rotation", label: "Rotation indexing", points: 1 },
          { id: "up-angle", label: "Angle readout", points: 1 },
          { id: "up-autostop", label: "Auto-stop at your angle", points: 1 },
          { id: "up-thick", label: "Thick-wall tooling", points: 1 },
          { id: "up-thin", label: "Thin-wall tooling", points: 1 },
          { id: "up-wiper", label: "Wiper dies", points: 1 },
        ],
      },
    ],
  },
  mandrelCompatibility: {
    summary: "Whether the maker offers mandrel bending on this machine. Its own bolt-on kit counts, and the review says when one is needed.",
    parts: [
      {
        title: "Mandrel",
        max: 4,
        kind: "tiers",
        column: "Mandrel offered",
        rows: [
          { id: "mandrel-bronze", label: "Bronze", points: 4 },
          { id: "mandrel-economy", label: "Plastic, aluminum or steel", points: 2 },
          { id: "mandrel-none", label: "None, or not documented", points: 0 },
        ],
      },
    ],
  },
  sBendCapability: {
    summary: "How close together it can make two bends in opposite directions.",
    parts: [
      {
        title: "S-bends",
        max: 3,
        kind: "tiers",
        column: "Straight tube left between the bends",
        rows: [
          { id: "sbend-true", label: "1/8\" or less (a true S-bend)", points: 3, note: "Shown by specs, photos or test pieces." },
          { id: "sbend-partial", label: "More than 1/8\", with the number published", points: 2 },
          { id: "sbend-none", label: "No number published, or no S-bends shown", points: 0 },
        ],
      },
    ],
  },
  usaManufacturingClaim: {
    summary: "What the maker says about being made in the USA. We score the words, and we don't inspect the factory.",
    parts: [
      {
        title: "USA claim",
        max: 2,
        kind: "tiers",
        column: "What the maker says",
        rows: [
          { id: "usa-full", label: "“Made in USA”, with no exceptions", points: 2 },
          { id: "usa-qualified", label: "A softer claim, such as “Assembled in USA” or “American made”", points: 1 },
          { id: "usa-none", label: "No USA claim", points: 0 },
        ],
      },
    ],
    notes: ["If the maker says “Made in USA” but its own site shows a major imported part for that machine, it gets 1 point. The review names the page and explains why."],
  },
  originDisclosure: {
    summary: "Whether the maker tells you where each main part comes from. Imported parts earn the same points as American ones.",
    parts: [
      {
        title: "Parts with a stated origin",
        max: 8,
        kind: "checklist",
        column: "Part",
        rows: [
          { id: "origin-frame", label: "Frame", points: 2 },
          { id: "origin-dies", label: "Dies", points: 2 },
          { id: "origin-hydraulics", label: "Hydraulics or power unit", points: 2 },
          { id: "origin-motor", label: "Pump or motor", points: 1 },
          { id: "origin-controls", label: "Controls", points: 1 },
        ],
      },
    ],
    notes: ["If a bender doesn't have a part, such as a motor on a manual one, it still gets those points."],
  },
  singleSourceSystem: {
    summary: "Whether you can buy everything you need to start bending from one place.",
    parts: [
      {
        title: "One place to buy",
        max: 2,
        kind: "tiers",
        column: "What you can buy",
        rows: [
          { id: "source-one", label: "The complete setup from one seller", points: 2 },
          { id: "source-more", label: "A needed part comes from somewhere else, or it isn't clear", points: 0 },
        ],
      },
    ],
    notes: ["A complete setup is the bender, dies, power, and a stand if it needs one."],
  },
  warrantySupport: {
    summary: "What the written warranty promises. We don't score how well the maker honors it.",
    parts: [
      {
        title: "Warranty",
        max: 3,
        kind: "tiers",
        column: "Published warranty",
        rows: [
          { id: "warranty-3", label: "3 years or more, or lifetime on the frame", points: 3 },
          { id: "warranty-2", label: "1 to 2 years", points: 2 },
          { id: "warranty-1", label: "Short, limited or vague", points: 1 },
          { id: "warranty-0", label: "None, sold as-is, or not mentioned", points: 0 },
        ],
      },
    ],
  },
};

export const pts = (n: number) => `${n} ${n === 1 ? "pt" : "pts"}`;
