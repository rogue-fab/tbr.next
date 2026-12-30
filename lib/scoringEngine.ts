/**
 * Legacy, but fully transparent, tube-bender scoring engine.
 *
 * This is a direct adaptation of the original Replit-era algorithm, rewritten
 * to be self-contained and defensive. It does NOT depend on any shared schema
 * or database models – it operates on a generic "product-like" shape.
 *
 * Integration into the current catalog happens via adapter code elsewhere.
 */

export type ScoringContext = {
  /**
   * Dataset min/max used for autoscaling in specific categories.
   * If omitted, those categories fall back to fixed thresholds (backward compatible).
   */
  minOdIn?: number | null;
  maxOdIn?: number | null;
  minBendAngleDeg?: number | null;
  maxBendAngleDeg?: number | null;

  /**
   * Value-for-money autoscale band (computed from a dataset snapshot).
   * Uses P10/P90 of rawValue = capabilityPoints/entryPrice.
   *
   * If omitted, Value for Money falls back to legacy entryPrice bands.
   */
  valueP10?: number | null;
  valueP90?: number | null;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function roundInt(n: number): number {
  return Math.round(n);
}

function lerpPointsClamped(
  value: number,
  lo: number,
  hi: number,
  minPoints: number,
  maxPoints: number,
): number {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
  if (hi <= lo) return 0;
  const v = clamp(value, lo, hi);
  const t = (v - lo) / (hi - lo);
  const raw = minPoints + t * (maxPoints - minPoints);
  return clamp(roundInt(raw), minPoints, maxPoints);
}

// NOTE: Autoscaling was tested and intentionally disabled for FTC safety and
// human reproducibility. The /scoring page defines fixed, explicit tiers for
// each category. Do not re-enable autoscaling without a full methodology and
// legal-risk review.
/**
 * Autoscale with "missing=0, lowest=1, highest=maxPoints" to maximize discrimination.
 * - If dataset min/max are missing, signal caller to use legacy fallback.
 * - If min==max, every defined value gets maxPoints (no discrimination possible).
 */
function minMaxScaledPoints(
  value: number | undefined,
  datasetMin: number | null | undefined,
  datasetMax: number | null | undefined,
  maxPoints: number,
): number {
  if (value == null || !Number.isFinite(value)) return 0; // undefined stays 0 by design
  if (datasetMin == null || datasetMax == null) return -1;
  if (!Number.isFinite(datasetMin) || !Number.isFinite(datasetMax)) return -1;
  if (datasetMax <= 0) return -1;
  if (datasetMin <= 0) return -1;

  // Clamp input into observed dataset range so outliers don't produce >maxPoints.
  const v = clamp(value, datasetMin, datasetMax);

  // If all machines share the same value, give full points to all defined values.
  if (datasetMax === datasetMin) return maxPoints;

  // Map: datasetMin -> 1, datasetMax -> maxPoints
  // points = 1 + round(((v - min)/(max - min)) * (maxPoints - 1))
  const t = (v - datasetMin) / (datasetMax - datasetMin);
  const raw = 1 + t * (maxPoints - 1);
  return clamp(roundInt(raw), 1, maxPoints);
}

// Extract leading integer tier from a string like "5 – Frame + dies + hydraulics..."
// or accept a numeric value directly. Clamps to [0, max].
function parseTier(raw: unknown, max: number): number {
  if (raw == null) return 0;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const n = raw;
    return Math.max(0, Math.min(max, n));
  }

  const text = String(raw).trim();
  const match = text.match(/^(\d+)/);
  if (!match) return 0;

  const n = Number(match[1]);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, n));
}

/**
 * Fixed "capability points per $1,000" → Value-for-Money points (0–16).
 *
 * This is a PUBLISHED, fixed scale — not dataset-relative — so a machine's value
 * score is reproducible by hand and never shifts just because the set of
 * reviewed machines changes. `perThousand` = capabilityPoints / (price / 1000).
 */
export function valuePointsForRatio(perThousand: number): number {
  if (!Number.isFinite(perThousand) || perThousand <= 0) return 0;
  // 2026-11 rebalance: max cut 20 → 16 (Value already re-counts every capability point,
  // so a 20-pt Value weight double-rewarded cheap capability). Thresholds unchanged.
  if (perThousand >= 30) return 16;
  if (perThousand >= 25) return 14;
  if (perThousand >= 20) return 11;
  if (perThousand >= 15) return 9;
  if (perThousand >= 12) return 6;
  if (perThousand >= 9) return 4;
  if (perThousand >= 6) return 2;
  return 1;
}

export interface ScoringCriteria {
  name: string;
  maxPoints: number;
  description: string;
  weight: number;
}

/**
 * Human-readable criteria reference. Not currently used in calculations, and
 * not kept perfectly in sync with the live scoring categories. Treat this as
 * legacy documentation only.
 */
export const SCORING_CRITERIA: ScoringCriteria[] = [
  {
    name: "Value for Money",
    maxPoints: 16,
    description: "Price-to-performance ratio based on base/minimum price of the range",
    weight: 0.16,
  },
  {
    name: "Ease of Use & Setup",
    maxPoints: 11,
    description: "Assembly time, portability, operation simplicity",
    weight: 0.11,
  },
  {
    name: "Max Diameter Capacity",
    maxPoints: 14,
    description: "Maximum tube diameter capability (CLR to be added later once fully documented).",
    weight: 0.14,
  },
  {
    name: "Bend Angle Capability",
    maxPoints: 9,
    description: "Maximum bend angle achievable (180°+ preferred)",
    weight: 0.09,
  },
  {
    name: "Wall Thickness Capability",
    maxPoints: 9,
    description: "Maximum wall thickness for 1.75\" OD DOM tubing, plus documented material coverage.",
    weight: 0.09,
  },
  {
    name: "Die Selection & Shapes",
    maxPoints: 8,
    description:
      "Available die coverage for round tube, pipe, square, EMT, metric round/square, plastic/urethane pressure dies, and other documented shapes.",
    weight: 0.08,
  },
  {
    name: "Years in Business",
    maxPoints: 3,
    description: "Company longevity and market experience (lightly weighted).",
    weight: 0.03,
  },
  {
    name: "Upgrade Path & Modularity",
    maxPoints: 8,
    description:
      "Documented upgrade path for power, LRA control (length, rotation, angle, auto-stop), and bend-quality tooling (thin/thick wall, wipers).",
    weight: 0.08,
  },
  {
    name: "Mandrel Compatibility",
    maxPoints: 4,
    description:
      "Mandrel bending capability – 0 for none, 2 for 'economy' mandrels, 4 for bronze or equivalent factory-supported system.",
    weight: 0.04,
  },
  {
    name: "S-Bend Capability",
    maxPoints: 3,
    description: "True S-bend (≤0.125\" straight between opposite bends) = 3; documented S-bend with a published minimum straight > 0.125\" = 2.",
    weight: 0.03,
  },
  {
    name: "USA Manufacturing (Disclosure-Based)",
    maxPoints: 5,
    description: "Tiered points based on what the manufacturer publicly claims about origin.",
    weight: 0.05,
  },
  {
    name: "Origin Transparency",
    maxPoints: 5,
    description: "How clearly the manufacturer documents origin of major components.",
    weight: 0.05,
  },
  {
    name: "Single-Source System",
    maxPoints: 2,
    description: "Binary: 2 pts if full system from one primary source, else 0.",
    weight: 0.02,
  },
  {
    name: "Warranty (Published Terms Only)",
    maxPoints: 3,
    description: "Published warranty strength (duration and coverage); not how often it is honored.",
    weight: 0.03,
  },
];

export interface ScoreBreakdownItem {
  criteria: string;
  points: number;
  maxPoints: number;
  reasoning: string;
  /** Rows of lib/scoringRules.ts this machine earned. Their points add up to `points`. */
  earned: string[];
}

/**
 * Minimal shape that the scoring algorithm expects. All fields are optional and
 * are handled defensively so we can adapt from different catalog shapes.
 */
export interface ScoringInput {
  id?: string;
  brand?: string;
  model?: string;
  priceRange?: string;
  entryPrice?: number;
  powerType?: string;
  portability?: "fixed" | "portable" | "portable_with_rolling_option" | "rolling_standard" | string;

  // Ease of Use & Setup (Category #2) – evidence-only fields
  hasManual?: boolean;
  hasOnMachineInstructions?: boolean;
  hasAngleReference?: boolean;
  hasSpringbackGuidance?: boolean;
  rotationAid?: "none" | "magnet_on_tube" | "clamp_on_analog" | "clamp_on_digital" | "chuck_or_indexer" | string;
  quickDieChange?: boolean;
  hasMfrYoutubeModelContent?: boolean;
  hasSetupMountingGuidance?: boolean;
  maxCapacity?: string;
  maxTubeOD?: number;
  maxBendAngle?: number;
  countryOfOrigin?: string;
  bendAngle?: number;
  wallThicknessCapacity?: string | number;
  /** OD (inches) the wall figure is actually published at, when not 1.75". Drives the carry-down rule. */
  wallThicknessPublishedAtOD?: number;
  features?: string[];
  materials?: string[];
  dieShapes?: string[];
  upgradeFlags?: string[];
  // Upgrade path & modularity flags (YES/NO in admin; normalized in engine)
  hasPowerUpgradePath?: string | boolean;
  lengthStop?: string | boolean;
  rotationIndexing?: string | boolean;
  angleMeasurement?: string | boolean;
  autoStop?: string | boolean;
  thickWallUpgrade?: string | boolean;
  thinWallUpgrade?: string | boolean;
  wiperDieSupport?: string | boolean;
  mandrelBender?: string;
  sBendCapability?: boolean | string;
  /** Maker-published minimum straight (inches) between opposite-direction bends. */
  sBendMinStraight?: number;
  // Disclosure-based scoring tiers (from admin overlay)
  usaManufacturingTier?: string | number | null;
  originTransparencyTier?: string | number | null;
  singleSourceSystemTier?: string | number | null;
  warrantyTier?: string | number | null;
  [key: string]: unknown;
}

export interface ScoredResult {
  totalScore: number;
  scoreBreakdown: ScoreBreakdownItem[];
}

/**
 * Core scoring function.
 *
 * This is a direct port of the original calculateTubeBenderScore(bender)
 * implementation, with added null/undefined guards and string coercion so that
 * it is safe to call even when some fields are missing.
 */
function portabilityPoints(portability: ScoringInput["portability"]): number {
  switch (String(portability ?? "").trim().toLowerCase()) {
    case "rolling_standard":
      return 3;
    case "portable_with_rolling_option":
      return 2;
    case "portable":
      return 1;
    case "fixed":
    default:
      return 0;
  }
}

function easeChecklistPoints(input: ScoringInput): number {
  let pts = 0;
  if (input.hasManual) pts += 1;
  if (input.hasOnMachineInstructions) pts += 1;
  if (input.hasAngleReference) pts += 1;
  if (input.hasSpringbackGuidance) pts += 1;

  const ra = String(input.rotationAid ?? "").trim().toLowerCase();
  // 1 pt only for clamp-on (analog/digital) or chuck/indexer. Magnet-only or none = 0.
  if (ra === "clamp_on_analog" || ra === "clamp_on_digital" || ra === "chuck_or_indexer") pts += 1;

  if (input.quickDieChange) pts += 1;
  if (input.hasMfrYoutubeModelContent) pts += 1;
  return pts;
}

/**
 * Canonical resolver for Max OD (inches).
 *
 * Accepts legacy aliases but centralizes interpretation in ONE place.
 * If value is missing or unparseable, returns null (scores 0).
 *
 * NOTE: This intentionally avoids dataset-relative logic.
 * Fixed tiers are the authoritative scoring model for Category #3.
 */
function resolveMaxOdIn(bender: ScoringInput): number | null {
  const raw =
    (bender as any)?.maxCapacity ??
    (bender as any)?.capacity ??
    null;
  const n = Number(String(raw ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Canonical resolver for maximum bend angle (degrees).
 *
 * Prefers `maxBendAngle` when present; falls back to legacy `bendAngle`.
 * Returns null if missing or unparseable.
 *
 * Fixed-tier scoring only. Dataset-relative autoscaling is intentionally disabled.
 */
function resolveMaxBendAngleDeg(bender: ScoringInput): number | null {
  const raw =
    (bender as any)?.maxBendAngle ??
    (bender as any)?.bendAngle ??
    null;
  const n = Number(String(raw ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function calculateTubeBenderScore(
  bender: ScoringInput,
  ctx?: ScoringContext,
): ScoredResult {
  const scoreBreakdown: ScoreBreakdownItem[] = [];
  let totalScore = 0;

  // 1. Value for Money (legacy stub; real value is layered in getProductScore)
  let valueScore = 0;
  const entryPrice = typeof (bender as any).entryPrice === "number" ? (bender as any).entryPrice : NaN;

  // We compute Value after the other categories so we can reuse their actual points.
  // Keep a placeholder breakdown item and overwrite it later.
  scoreBreakdown.push({
    criteria: "Value for Money",
    points: 0,
    maxPoints: 16,
    reasoning: "Value for Money pending calculation.",
    earned: [],
  });

  // IMPORTANT: Value points are added at the end (after capability categories are scored).

  // 2. Ease of Use & Setup (10 points)
  //
  // Evidence-only scoring: 0–3 portability + 0–7 evidence checklist. No brand scoring. No subjective tiers.
  const easePort = portabilityPoints(bender.portability);
  const easeChk = easeChecklistPoints(bender);
  const easePoints = Math.min(10, easePort + easeChk);

  const rotationSlug = String(bender.rotationAid ?? "").trim().toLowerCase();
  const easeEarned = [["move-fixed", "move-portable", "move-option", "move-rolling"][easePort]];
  if (bender.hasManual) easeEarned.push("ease-manual");
  if (bender.hasOnMachineInstructions) easeEarned.push("ease-instructions");
  if (bender.hasAngleReference) easeEarned.push("ease-angle");
  if (bender.hasSpringbackGuidance) easeEarned.push("ease-springback");
  if (["clamp_on_analog", "clamp_on_digital", "chuck_or_indexer"].includes(rotationSlug)) easeEarned.push("ease-rotation");
  if (bender.quickDieChange) easeEarned.push("ease-dies");
  if (bender.hasMfrYoutubeModelContent) easeEarned.push("ease-video");

  scoreBreakdown.push({
    criteria: "Ease of Use & Setup",
    points: easePoints,
    maxPoints: 10,
    reasoning:
      `${easePort} of 3 pts for moving it, and ${easeChk} of 7 pts for help and features.` +
      (bender.hasManual ? "" : " We didn't find a manual online. One may ship with the machine, but only a manual you can read online scores.") +
      (rotationSlug === "magnet_on_tube" ? " Its rotation aid is a magnet on the tube, which doesn't count." : ""),
    earned: easeEarned,
  });
  totalScore += easePoints;

  // 3. Max Diameter Capability (14 pts; was 10 before the 2026-11 rebalance)
  // Fixed tiers only (FTC-safe, human reproducible). CLR is display-only (not scored).
  {
    const maxPoints = 14;
    const od = (() => {
      // legacy input is often a string field (maxCapacity) representing OD in inches
      const raw = bender?.maxCapacity ?? (bender as any)?.capacity ?? "";
      const n = Number(String(raw).trim());
      return Number.isFinite(n) ? n : undefined;
    })();

    let pts = 0;
    const v = od ?? 0;
    if (v >= 2.5) pts = 14;
    else if (v >= 2.375) pts = 12;
    else if (v >= 2.25) pts = 11;
    else if (v >= 2.0) pts = 9;
    else if (v >= 1.75) pts = 6;
    else if (v >= 1.5) pts = 4;
    else if (v > 0) pts = 2;
    else pts = 0;

    totalScore += pts;
    scoreBreakdown.push({
      criteria: "Max Diameter Capability",
      points: pts,
      maxPoints,
      reasoning:
        od != null
          ? `The largest round tube it's rated for is ${od}".`
          : "The maker doesn't publish a largest tube size, so this scores 0.",
      earned: [
        v >= 2.5 ? "od-2.5" : v >= 2.375 ? "od-2.375" : v >= 2.25 ? "od-2.25" : v >= 2 ? "od-2" : v >= 1.75 ? "od-1.75" : v >= 1.5 ? "od-1.5" : v > 0 ? "od-small" : "od-none",
      ],
    });
  }

  // 4. Bend Angle Capability (9 pts)
  // Fixed tiers only (FTC-safe, human reproducible).
  {
    const maxPoints = 9;
    const angle = (() => {
      const raw = bender?.bendAngle ?? (bender as any)?.maxBendAngle ?? "";
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    })();

    let pts = 0;
    const a = angle ?? 0;
    if (a >= 190) pts = 9;
    else if (a >= 180) pts = 7;
    else if (a >= 120) pts = 4;
    else if (a > 0) pts = 2;
    else pts = 0;

    totalScore += pts;
    scoreBreakdown.push({
      criteria: "Bend Angle Capability",
      points: pts,
      maxPoints,
      reasoning:
        angle != null
          ? `Its largest published bend is ${angle}°.`
          : "The maker doesn't publish a largest bend angle, so this scores 0.",
      earned: [a >= 190 ? "angle-190" : a >= 180 ? "angle-180" : a >= 120 ? "angle-120" : a > 0 ? "angle-small" : "angle-none"],
    });
  }

  // 5. Stress Capacity & Materials (10 points)
  //
  // Evidence-only scoring, two independent parts:
  // - Thickness points (0–6) from published max wall thickness for 1.75" OD DOM.
  // - Materials points (0–4) from count of documented compatible materials (from a fixed list).
  // A missing wall figure costs only the thickness points; materials still count.
  //
  // Carry-down rule: when the maker publishes the max wall only at a LARGER OD
  // (wallThicknessPublishedAtOD > 1.75), we credit that same wall at 1.75". A
  // tube's bending resistance grows with roughly OD² × wall, so the same wall on
  // a smaller tube needs less force: the figure is a proven floor, never scaled
  // up. A rating published only at a SMALLER OD is never carried up.
  let thicknessScore = 0;
  let materialScore = 0;
  const wallRaw = bender.wallThicknessCapacity;
  const atOD = bender.wallThicknessPublishedAtOD;
  const carriedDown = typeof atOD === "number" && Number.isFinite(atOD) && atOD > 1.75;
  const carriedUp = typeof atOD === "number" && Number.isFinite(atOD) && atOD < 1.75;
  const wallBasis = (w: unknown) =>
    carriedDown
      ? `The maker lists a ${w}" wall for ${atOD}" tube, so we use that same wall for 1-3/4" tube.`
      : `The thickest wall it lists for 1-3/4" DOM steel tube is ${w}".`;
  let wallReasonPart: string;
  let materialReasonPart = "";

  if (wallRaw !== undefined && wallRaw !== null && wallRaw !== "" && carriedUp) {
    thicknessScore = 0;
    wallReasonPart = `The maker only lists a ${wallRaw}" wall for ${atOD}" tube. That's smaller than 1-3/4", so it doesn't count.`;
  } else if (wallRaw !== undefined && wallRaw !== null && wallRaw !== "") {
    const thickness = parseFloat(String(wallRaw));
    if (Number.isFinite(thickness)) {
      // Thickness points (0–6) — fixed thresholds
      // 0: undefined/missing
      // 1: ≥ 0.095"
      // 2: ≥ 0.120"
      // 3: ≥ 0.156"
      // 4: ≥ 0.188"
      // 5: ≥ 0.250"
      // 6: ≥ 0.875" (solid bar; half of 1.75" is 0.875")
      if (thickness >= 0.875) {
        thicknessScore = 6;
        wallReasonPart = `It can bend solid bar up to 1-3/4" across.`;
      } else if (thickness >= 0.25) {
        thicknessScore = 5;
        wallReasonPart = wallBasis(wallRaw);
      } else if (thickness >= 0.188) {
        thicknessScore = 4;
        wallReasonPart = wallBasis(wallRaw);
      } else if (thickness >= 0.156) {
        thicknessScore = 3;
        wallReasonPart = wallBasis(wallRaw);
      } else if (thickness >= 0.12) {
        thicknessScore = 2;
        wallReasonPart = wallBasis(wallRaw);
      } else if (thickness >= 0.095) {
        thicknessScore = 1;
        wallReasonPart = wallBasis(wallRaw);
      } else {
        thicknessScore = 0;
        wallReasonPart = `${wallBasis(wallRaw)} That's too thin to score.`;
      }
    } else {
      thicknessScore = 0;
      wallReasonPart = "We couldn't read its wall thickness, so that part scores 0.";
    }
  } else {
    // No published wall data at or above the reference size: thickness only.
    thicknessScore = 0;
    wallReasonPart =
      "The maker doesn't list a wall thickness for 1-3/4\" DOM tube or anything larger, so that part scores 0.";
  }

  {
    // Materials scoring (0–4 points), independent of wall thickness
    // Fixed list (count only what is explicitly documented):
    // Steel, Stainless, 4130, Aluminum, Titanium, Copper, Brass
    // Points:
    // 0 = not listed
    // 1 = 1+ in list
    // 2 = 3+ in list
    // 3 = 5+ in list
    // 4 = 7+ in list (all covered)
    const rawMaterials = Array.isArray(bender.materials)
      ? (bender.materials as unknown[])
      : [];

    const materialSlugs = rawMaterials
      .map((m) => String(m || "").trim().toLowerCase())
      .filter(Boolean);

    let hasSteel = false;
    let hasStainless = false;
    let has4130 = false;
    let hasAluminum = false;
    let hasTitanium = false;
    let hasCopper = false;
    let hasBrass = false;

    for (const label of materialSlugs) {
      // Stainless first so "stainless steel" doesn't double-count as "steel"
      if (label.includes("stainless") || label === "ss" || label.includes("304") || label.includes("316")) {
        hasStainless = true;
        continue;
      }
      if (label.includes("4130") || label.includes("chromoly") || label.includes("chromo")) has4130 = true;
      if (label.includes("alum")) hasAluminum = true;
      if (label.includes("titanium") || label === "ti") hasTitanium = true;
      if (label.includes("copper") || label === "cu") hasCopper = true;
      // Treat "bronze" as part of the Brass bucket (common real-world docs use brass/bronze interchangeably as copper alloys)
      if (label.includes("brass") || label.includes("bronze")) hasBrass = true;
      if (label.includes("mild") || label.includes("carbon steel") || label === "steel" || (label.includes("steel") && !label.includes("stainless"))) {
        hasSteel = true;
      }
    }

    if (rawMaterials.length === 0) {
      materialScore = 0;
      materialReasonPart =
        "The maker doesn't list which metals it can bend.";
    } else {
      const covered: string[] = [];
      if (hasSteel) covered.push("steel");
      if (hasStainless) covered.push("stainless");
      if (has4130) covered.push("4130");
      if (hasAluminum) covered.push("aluminum");
      if (hasTitanium) covered.push("titanium");
      if (hasCopper) covered.push("copper");
      if (hasBrass) covered.push("brass/bronze");

      const coveredCount = covered.length;
      if (coveredCount >= 7) materialScore = 4;
      else if (coveredCount >= 5) materialScore = 3;
      else if (coveredCount >= 3) materialScore = 2;
      else if (coveredCount >= 1) materialScore = 1;
      else materialScore = 0;

      materialReasonPart =
        coveredCount > 0
          ? `Metals listed: ${covered.join(", ")}.`
          : "None of the metals it lists are on our list of 7.";
    }
  }

  const wallScore = Math.max(0, Math.min(10, thicknessScore + materialScore));

  scoreBreakdown.push({
    criteria: "Stress Capacity & Materials",
    points: wallScore,
    maxPoints: 10,
    reasoning: `${wallReasonPart} ${materialReasonPart}`.trim(),
    earned: [
      ["wall-none", "wall-0.095", "wall-0.12", "wall-0.156", "wall-0.188", "wall-0.25", "wall-0.875"][thicknessScore],
      ["metal-0", "metal-1", "metal-3", "metal-5", "metal-7"][materialScore],
    ],
  });
  totalScore += wallScore;

  // 6. Die Selection & Shapes (8 points)
  //
  // 8 fixed buckets, 1 point each (max 8 pts):
  // - Round tube
  // - Pipe
  // - Square tube
  // - EMT
  // - Metric round
  // - Metric square / rectangular
  // - Plastic / urethane pressure dies
  // - Other documented shapes (e.g. rectangular-only, hex, etc.)
  //
  // Admin stores this as a comma-separated list of labels in `dieShapes`.
  const rawDieShapes = (bender as any).dieShapes;
  let dieTokens: string[] = [];

  if (Array.isArray(rawDieShapes)) {
    dieTokens = rawDieShapes
      .map((s: unknown) => String(s ?? "").trim())
      .filter(Boolean);
  } else if (typeof rawDieShapes === "string") {
    dieTokens = rawDieShapes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const dieSlugs = dieTokens.map((s) => s.toLowerCase());

  const hasRound = dieSlugs.some(
    (s) => s.includes("round") && s.includes("tube"),
  );
  const hasPipe = dieSlugs.some((s) => s.includes("pipe"));
  const hasSquare = dieSlugs.some(
    (s) => s.includes("square") && s.includes("tube"),
  );
  const hasEmt = dieSlugs.some((s) => s.includes("emt"));
  const hasMetricRound = dieSlugs.some(
    (s) =>
      s.includes("metric") &&
      (s.includes("round") || s.includes("od")),
  );
  const hasMetricSquareRect = dieSlugs.some(
    (s) =>
      s.includes("metric") &&
      (s.includes("square") || s.includes("rect")),
  );
  const hasPlastic = dieSlugs.some(
    (s) => s.includes("plastic") || s.includes("urethane"),
  );
  const hasOtherShape = dieSlugs.some(
    (s) =>
      s.includes("other") ||
      s.includes("hex") ||
      (s.includes("rectangular") && !s.includes("tube")),
  );

  let dieScore = 0;
  if (hasRound) dieScore += 1;
  if (hasPipe) dieScore += 1;
  if (hasSquare) dieScore += 1;
  if (hasEmt) dieScore += 1;
  if (hasMetricRound) dieScore += 1;
  if (hasMetricSquareRect) dieScore += 1;
  if (hasPlastic) dieScore += 1;
  if (hasOtherShape) dieScore += 1;

  if (dieScore > 8) dieScore = 8;

  const coveredShapes: string[] = [];
  if (hasRound) coveredShapes.push("round tube");
  if (hasPipe) coveredShapes.push("pipe");
  if (hasSquare) coveredShapes.push("square tube");
  if (hasEmt) coveredShapes.push("EMT");
  if (hasMetricRound) coveredShapes.push("metric round");
  if (hasMetricSquareRect) coveredShapes.push("metric square/rectangular");
  if (hasPlastic) coveredShapes.push("plastic/urethane pressure dies");
  if (hasOtherShape) coveredShapes.push("other documented shapes");

  scoreBreakdown.push({
    criteria: "Die Selection & Shapes",
    points: dieScore,
    maxPoints: 8,
    reasoning:
      coveredShapes.length === 0
        ? "The maker doesn't list any dies for this bender, so this scores 0."
        : "We count a die type only if the maker says it fits this bender, including dies from other brands it names.",
    earned: ([
      [hasRound, "die-round"], [hasPipe, "die-pipe"], [hasSquare, "die-square"], [hasEmt, "die-emt"],
      [hasMetricRound, "die-metric-round"], [hasMetricSquareRect, "die-metric-square"], [hasPlastic, "die-plastic"], [hasOtherShape, "die-other"],
    ] as [boolean, string][]).filter(([on]) => on).map(([, id]) => id),
  });
  totalScore += dieScore;

  // 7. Track Record (Years in Business) (3 points)
  //
  // Scored ONLY from stated years-in-business when available.
  // If years are missing, this category scores 0 rather than guessing from brand.
  let businessScore = 0;
  const years = (bender as any).yearsInBusiness;
  const yearsNum =
    typeof years === "number"
      ? years
      : (() => {
          const n = parseFloat(String(years ?? "").replace(/[^0-9.+-]/g, ""));
          return Number.isFinite(n) ? n : NaN;
        })();

  // Prefer numeric years when available; otherwise score 0.
  if (Number.isFinite(yearsNum)) {
    if (yearsNum >= 25) businessScore = 3;
    else if (yearsNum >= 10) businessScore = 2;
    else if (yearsNum > 0) businessScore = 1;
    else businessScore = 0;
  } else {
    businessScore = 0;
  }

  scoreBreakdown.push({
    criteria: "Track Record (Years in Business)",
    points: businessScore,
    maxPoints: 3,
    reasoning:
      Number.isFinite(yearsNum) && yearsNum > 0
        ? yearsNum > 1800 ? `The brand has been in business since ${yearsNum}.` : `The brand has been in business for ${yearsNum} years.`
        : "The maker doesn't say how long it has been in business, so this scores 0.",
    earned: [["years-none", "years-1", "years-10", "years-25"][businessScore]],
  });
  totalScore += businessScore;

  // 8. Upgrade Path & Modularity (8 points)
  //
  // 8 discrete flags, 1 point each:
  //
  //   A. Power upgrade path (1)
  //      hasPowerUpgradePath
  //
  //   B. LRA control path (4)
  //      hasLengthStop
  //      hasRotationIndexing
  //      hasAngleMeasurement
  //      hasAutoStop
  //
  //   C. Bend-quality tooling upgrades (3)
  //      hasThickWallUpgrade
  //      hasThinWallUpgrade
  //      hasWiperDieSupport
  //
  // Total possible: 8 points.
  const normalizeFlag = (v: unknown): boolean => {
    if (typeof v === "boolean") return v;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      return s === "yes" || s === "y" || s === "true" || s === "1";
    }
    return false;
  };

  const hasPowerUpgradePath = normalizeFlag(
    (bender as any).hasPowerUpgradePath ?? (bender as any).powerUpgradePath,
  );
  const hasLengthStop = normalizeFlag(
    (bender as any).hasLengthStop ?? (bender as any).lengthStop,
  );
  const hasRotationIndexing = normalizeFlag(
    (bender as any).hasRotationIndexing ?? (bender as any).rotationIndexing,
  );
  const hasAngleMeasurement = normalizeFlag(
    (bender as any).hasAngleMeasurement ?? (bender as any).angleMeasurement,
  );
  const hasAutoStop = normalizeFlag(
    (bender as any).hasAutoStop ?? (bender as any).autoStop,
  );
  const hasThickWallUpgrade = normalizeFlag(
    (bender as any).hasThickWallUpgrade ?? (bender as any).thickWallUpgrade,
  );
  const hasThinWallUpgrade = normalizeFlag(
    (bender as any).hasThinWallUpgrade ?? (bender as any).thinWallUpgrade,
  );
  const hasWiperDieSupport = normalizeFlag(
    (bender as any).hasWiperDieSupport ?? (bender as any).wiperDieSupport,
  );

  let upgradeScore = 0;

  // A. Power upgrade path (1)
  if (hasPowerUpgradePath) upgradeScore += 1;

  // B. LRA control path (4)
  if (hasLengthStop) upgradeScore += 1;
  if (hasRotationIndexing) upgradeScore += 1;
  if (hasAngleMeasurement) upgradeScore += 1;
  if (hasAutoStop) upgradeScore += 1;

  // C. Bend-quality tooling upgrades (3)
  if (hasThickWallUpgrade) upgradeScore += 1;
  if (hasThinWallUpgrade) upgradeScore += 1;
  if (hasWiperDieSupport) upgradeScore += 1;

  if (upgradeScore > 8) upgradeScore = 8;

  const upgradePieces: string[] = [];
  if (hasPowerUpgradePath) upgradePieces.push("power upgrade path");
  if (hasLengthStop) upgradePieces.push("length backstop / stop system");
  if (hasRotationIndexing) upgradePieces.push("rotation indexing for bend-to-bend alignment");
  if (hasAngleMeasurement) upgradePieces.push("built-in or machine-mounted angle readout");
  if (hasAutoStop) upgradePieces.push("auto-stop for bend angle");
  if (hasThickWallUpgrade) upgradePieces.push("thick-wall specific tooling or capacity upgrades");
  if (hasThinWallUpgrade) upgradePieces.push("thin-wall / AL / stainless bend-quality upgrades");
  if (hasWiperDieSupport) upgradePieces.push("support for wiper dies");

  scoreBreakdown.push({
    criteria: "Upgrade Path & Modularity",
    points: upgradeScore,
    maxPoints: 8,
    reasoning:
      upgradePieces.length === 0
        ? "The maker doesn't list any of these upgrades, so this scores 0."
        : `The maker offers ${upgradePieces.length} of these 8 upgrades.`,
    earned: ([
      [hasPowerUpgradePath, "up-power"], [hasLengthStop, "up-length"], [hasRotationIndexing, "up-rotation"], [hasAngleMeasurement, "up-angle"],
      [hasAutoStop, "up-autostop"], [hasThickWallUpgrade, "up-thick"], [hasThinWallUpgrade, "up-thin"], [hasWiperDieSupport, "up-wiper"],
    ] as [boolean, string][]).filter(([on]) => on).map(([, id]) => id),
  });
  totalScore += upgradeScore;

  // 9. Mandrel Compatibility (4 points)
  //
  // 3-tier mapping (canonical tokens):
  // - "none"    → 0 pts
  // - "economy" → 2 pts (plastic/aluminum/steel or otherwise non-bronze)
  // - "bronze"  → 4 pts (nickel/bronze or equivalent bronze-class system, factory-supported)
  let mandrelScore = 0;
  const mandrelRaw = String(
    (bender as any).mandrel ?? (bender as any).mandrelBender ?? "",
  )
    .trim()
    .toLowerCase();

  if (mandrelRaw === "bronze" || mandrelRaw.includes("bronze") || mandrelRaw.includes("nickel")) {
    mandrelScore = 4;
  } else if (mandrelRaw === "economy") {
    mandrelScore = 2;
  } else {
    mandrelScore = 0;
  }

  const mandrelReason =
    mandrelScore === 4
      ? "The maker offers a bronze mandrel for this bender."
      : mandrelScore === 2
      ? "The maker offers a mandrel for this bender, but not a bronze one."
      : "The maker doesn't document mandrel bending on this bender.";

  scoreBreakdown.push({
    criteria: "Mandrel Compatibility",
    points: mandrelScore,
    maxPoints: 4,
    reasoning: mandrelReason,
    earned: [mandrelScore === 4 ? "mandrel-bronze" : mandrelScore === 2 ? "mandrel-economy" : "mandrel-none"],
  });
  totalScore += mandrelScore;

  // 10. S-Bend Capability (3 points)
  let sBendScore = 0;
  const rawSBend = (bender as any).sBendCapability;
  // Admin UIs often store booleans; "unchecked" can mean either explicit "No" OR simply "not entered".
  // Distinguish using presence of evidence/source fields when available.
  const sbendEvidenceText = [
    (bender as any).sBendCapabilitySource1,
    (bender as any).sBendCapabilitySource2,
    (bender as any).sBendCapabilityNotes,
  ]
    .map((v: unknown) => String(v ?? "").trim())
    .filter(Boolean)
    .join(" | ");
  const hasSBendEvidence = sbendEvidenceText.length > 0;

  let sBendState: "yes" | "partial" | "no" | "unknown" = "unknown";
  if (typeof rawSBend === "string" && rawSBend.trim().toLowerCase().startsWith("partial")) {
    sBendState = "partial";
  } else if (typeof rawSBend === "boolean") {
    // If false but no evidence fields exist, treat as unknown (not entered) rather than a hard "No".
    sBendState = rawSBend ? "yes" : (hasSBendEvidence ? "no" : "unknown");
  } else if (typeof rawSBend === "string") {
    const s = rawSBend.trim().toLowerCase();
    if (["yes", "true", "y", "1"].includes(s)) sBendState = "yes";
    else if (["no", "false", "n", "0"].includes(s)) sBendState = hasSBendEvidence ? "no" : "unknown";
    else sBendState = "unknown";
  } else {
    sBendState = "unknown";
  }

  // Published minimum straight between opposite bends, when the maker gives one.
  const sbStraightRaw = Number((bender as any).sBendMinStraight);
  const sbStraight = Number.isFinite(sbStraightRaw) && sbStraightRaw >= 0 ? sbStraightRaw : null;
  let sBendTierLabel: "full" | "partial" | "none" = "none";
  if (sBendState === "yes" && (sbStraight == null || sbStraight <= 0.125)) sBendTierLabel = "full";
  else if ((sBendState === "yes" || sBendState === "partial") && sbStraight != null && sbStraight > 0.125) sBendTierLabel = "partial";
  else if (sBendState === "partial" && sbStraight != null && sbStraight <= 0.125) sBendTierLabel = "full";
  if (sBendTierLabel === "full") sBendScore = 3;
  else if (sBendTierLabel === "partial") sBendScore = 2;

  const sBendReason =
    sBendTierLabel === "full"
      ? "It makes true S-bends, with 1/8\" or less of straight tube between the bends."
      : sBendTierLabel === "partial"
      ? `The maker says it needs at least ${sbStraight}" of straight tube between the bends.`
      : sBendState === "partial"
      ? "The maker shows S-bends but doesn't say how much straight tube it needs between them."
      : sBendState === "no"
      ? "What the maker publishes doesn't show a true S-bend."
      : "The maker doesn't publish anything about S-bends.";

  scoreBreakdown.push({
    criteria: "S-Bend Capability",
    points: sBendScore,
    maxPoints: 3,
    reasoning: sBendReason,
    earned: [sBendTierLabel === "full" ? "sbend-true" : sBendTierLabel === "partial" ? "sbend-partial" : "sbend-none"],
  });
  totalScore += sBendScore;

  // 11. USA Manufacturing Claim (2 points)
  //
  // Scores ONLY the strength of the manufacturer's own origin CLAIM (the words
  // they use), not the actual origin. The real origin points come from Origin
  // Disclosure (#12).
  //   2 = flat, FTC-unqualified "Made in USA" claim
  //   1 = qualified / loose USA claim ("assembled in USA", "American made", or
  //       "Made in USA" alongside disclosed imported content)
  //   0 = no USA claim (imported, foreign, or silent)
  const usaClaim = parseTier((bender as any).usaClaim, 2);
  scoreBreakdown.push({
    criteria: "USA Manufacturing Claim",
    points: usaClaim,
    maxPoints: 2,
    reasoning:
      usaClaim >= 2
        ? "The maker says “Made in USA” with no exceptions."
        : usaClaim === 1
        ? "The maker makes a softer USA claim, or its own site shows a major imported part."
        : "The maker doesn't claim this bender is made in the USA.",
    earned: [usaClaim >= 2 ? "usa-full" : usaClaim === 1 ? "usa-qualified" : "usa-none"],
  });
  totalScore += usaClaim;

  // 12. Origin Disclosure (8 points) — the "real" USA/origin points.
  //
  // Country-NEUTRAL: rewards documenting where major components come from (USA
  // OR imported both count). For each component the manufacturer publishes a
  // specific origin ("documented") OR the machine simply doesn't have that part
  // ("n/a"), the component earns its weight. Undocumented / blank => 0.
  const DISCLOSURE_COMPONENTS: { key: string; label: string; weight: number }[] = [
    { key: "discloseFrame", label: "frame", weight: 2 },
    { key: "discloseDies", label: "dies", weight: 2 },
    { key: "discloseHydraulics", label: "hydraulics", weight: 2 },
    { key: "discloseMotor", label: "pump/motor", weight: 1 },
    { key: "discloseControls", label: "controls", weight: 1 },
  ];
  let disclosureScore = 0;
  const disclosedParts: string[] = [];
  const absentParts: string[] = [];
  const originEarned: string[] = [];
  for (const comp of DISCLOSURE_COMPONENTS) {
    const st = String((bender as any)[comp.key] ?? "").trim().toLowerCase();
    const earns = st.startsWith("documented") || st.startsWith("n/a") || st === "na";
    if (earns) {
      disclosureScore += comp.weight;
      (st.startsWith("n") ? absentParts : disclosedParts).push(comp.label);
      originEarned.push(comp.key.replace("disclose", "origin-").toLowerCase());
    }
  }
  scoreBreakdown.push({
    criteria: "Origin Disclosure",
    points: disclosureScore,
    maxPoints: 8,
    reasoning:
      (disclosedParts.length
        ? `The maker says where these come from: ${disclosedParts.join(", ")}.`
        : "The maker doesn't say where any of its main parts come from.") +
      (absentParts.length ? ` This bender doesn't have these, so they count too: ${absentParts.join(", ")}.` : ""),
    earned: originEarned,
  });
  totalScore += disclosureScore;

  // 13. Single-Source System (2 points, binary)
  //
  // Binary by design:
  // - 2 pts: complete, fully functional system (frame + dies + hydraulics/lever)
  //          available from one primary manufacturer/storefront.
  // - 0 pts: anything else (including “one part sourced elsewhere”).
  const singleSourceTier = parseTier(
    (bender as any).singleSourceSystemTier,
    2,
  );
  // A machine that REQUIRES a stand the maker doesn't sell cannot be single-source
  // (you must go elsewhere for a mandatory part), so force it to 0 regardless.
  const standRequiredUnavailable = String((bender as any).standStatus ?? "")
    .toLowerCase()
    .includes("imputed");
  const singleSourceScore =
    !standRequiredUnavailable && singleSourceTier === 2 ? 2 : 0;

  scoreBreakdown.push({
    criteria: "Single-Source System",
    points: singleSourceScore,
    maxPoints: 2,
    reasoning:
      singleSourceScore === 2
        ? "You can buy the complete setup from one place."
        : standRequiredUnavailable
        ? "It needs a stand, and the maker doesn't sell one."
        : "We found no proof that you can buy the complete setup from one place.",
    earned: [singleSourceScore === 2 ? "source-one" : "source-more"],
  });
  totalScore += singleSourceScore;

  // 14. Warranty Support (3 points)
  //
  // Direct 0–3 mapping from admin tier:
  // 0 = no warranty mentioned / sold as-is
  // 1 = very short or vague coverage
  // 2 = clear 1–2 year coverage
  // 3 = clear multi-year or lifetime frame coverage
  const warrantySupportTier = parseTier((bender as any).warrantyTier, 3);
  const warrantyReason = [
    "The maker doesn't publish a warranty for this bender, or sells it as-is.",
    "The warranty is short, limited or vague.",
    "The maker publishes a 1 to 2 year warranty.",
    "The maker publishes a warranty of 3 years or more, or lifetime cover on the frame.",
  ][warrantySupportTier];

  scoreBreakdown.push({
    criteria: "Warranty (Published Terms Only)",
    points: warrantySupportTier,
    maxPoints: 3,
    reasoning: warrantyReason,
    earned: [`warranty-${warrantySupportTier}`],
  });
  totalScore += warrantySupportTier;

  // 1. Value for Money (FIXED "capability per $1,000" scale)
  //
  // capabilityPoints = sum of the 10 capability categories (71 possible):
  //   Ease, Max Diameter, Bend Angle, Stress/Materials, Dies, Upgrade, Mandrel,
  //   S-Bend, Single-Source, Warranty. Excludes Value itself, the USA claim,
  //   Origin disclosure, and Years in business.
  //
  // ratio = capabilityPoints / (entryPrice / 1000) = capability points earned
  // per $1,000 of complete-system price, mapped to 0-16 on a fixed, published
  // scale (see valuePointsForRatio). Reproducible by hand and stable over time.
  // Missing/invalid price -> 0 (no guessing).
  const maxValuePoints = 16;

  const findPts = (name: string): number => {
    const it = scoreBreakdown.find((x) => x.criteria === name);
    return it ? it.points : 0;
  };

  // Itemize the 10 capability categories so the reader can see how the
  // capability total was built (short label + points earned).
  const capParts: Array<[string, number]> = [
    ["Ease of Use", findPts("Ease of Use & Setup")],
    ["Max Diameter", findPts("Max Diameter Capability")],
    ["Bend Angle", findPts("Bend Angle Capability")],
    ["Stress/Materials", findPts("Stress Capacity & Materials")],
    ["Dies", findPts("Die Selection & Shapes")],
    ["Upgrades", findPts("Upgrade Path & Modularity")],
    ["Mandrel", findPts("Mandrel Compatibility")],
    ["S-Bend", findPts("S-Bend Capability")],
    ["Single-Source", findPts("Single-Source System")],
    ["Warranty", findPts("Warranty (Published Terms Only)")],
  ];
  const capabilityPoints = capParts.reduce((s, [, p]) => s + p, 0);
  const capBreakdown = capParts.map(([n, p]) => `${n} ${p}`).join(" + ");

  let valueReason: string;
  let valueRow = "value-none";
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    valueScore = 0;
    valueReason =
      "There's no published price for a complete setup, so this scores 0.";
  } else {
    const perThousand = capabilityPoints / (entryPrice / 1000);
    valueScore = valuePointsForRatio(perThousand);
    valueRow =
      ({ 16: "value-30", 14: "value-25", 11: "value-20", 9: "value-15", 6: "value-12", 4: "value-9", 2: "value-6", 1: "value-low" } as Record<number, string>)[valueScore] ?? "value-none";
    const standNote = String((bender as any).standStatus ?? "")
      .toLowerCase()
      .includes("imputed")
      ? " The price includes $200 for a stand, because it needs one and the maker doesn't sell it."
      : "";
    valueReason =
      `It earned ${capabilityPoints} of 71 capability points (${capBreakdown}). ` +
      `${capabilityPoints} points ÷ $${Math.round(entryPrice).toLocaleString("en-US")} × 1,000 = ${perThousand.toFixed(1)} points per $1,000.` +
      standNote;
  }

  // Overwrite the placeholder Value breakdown item (index 0).
  scoreBreakdown[0] = {
    criteria: "Value for Money",
    points: valueScore,
    maxPoints: maxValuePoints,
    reasoning: valueReason,
    earned: [valueRow],
  };

  totalScore += valueScore;

  return {
    totalScore,
    scoreBreakdown,
  };
}
