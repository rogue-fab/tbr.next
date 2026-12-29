// lib/scoringExplainers.ts
//
// Which data fields, and so which citations, back each scoring category. The
// points tables themselves are in lib/scoringRules.ts.

/**
 * Which admin data fields feed each scoring category. Used to gather the
 * citations (the <field>Source1 / Source2 / Notes / UserCode entries) that back
 * a category's score, so proof shows up right under the number.
 */
export const CATEGORY_CITATION_FIELDS: Record<string, string[]> = {
  valueForMoney: [
    "framePriceMin", "framePriceMax", "diePriceMin", "diePriceMax",
    "hydraulicPriceMin", "hydraulicPriceMax", "standPriceMin", "standPriceMax",
  ],
  easeOfUseSetup: [
    "portability", "hasManual", "hasOnMachineInstructions", "hasAngleReference",
    "hasSpringbackGuidance", "rotationAid", "quickDieChange", "hasMfrYoutubeModelContent",
  ],
  maxDiameterRadius: ["maxCapacity"],
  bendAngleCapability: ["bendAngle"],
  wallThicknessCapability: ["wallThicknessCapacity", "wallThicknessPublishedAtOD", "materials"],
  dieSelectionShapes: ["dieShapes"],
  yearsInBusiness: ["yearsInBusiness"],
  upgradePathModularity: [
    "hasPowerUpgradePath", "lengthStop", "rotationIndexing", "angleMeasurement",
    "autoStop", "thickWallUpgrade", "thinWallUpgrade", "wiperDieSupport",
  ],
  mandrelCompatibility: ["mandrel"],
  sBendCapability: ["sBendCapability", "sBendMinStraight"],
  usaManufacturingClaim: ["usaClaim", "usaClaimReason"],
  originDisclosure: [
    "discloseFrame", "discloseDies", "discloseHydraulics", "discloseMotor", "discloseControls",
  ],
  singleSourceSystem: ["singleSourceSystemTier"],
  warrantySupport: ["warrantyTier"],
};

/** Compact, reader-facing labels for the citation fields. Falls back to the key. */
export const CITATION_FIELD_LABELS: Record<string, string> = {
  framePriceMin: "Frame price (min)", framePriceMax: "Frame price (max)",
  diePriceMin: "Die price (min)", diePriceMax: "Die price (max)",
  hydraulicPriceMin: "Hydraulics price (min)", hydraulicPriceMax: "Hydraulics price (max)",
  standPriceMin: "Stand price (min)", standPriceMax: "Stand price (max)",
  portability: "Portability", hasManual: "Manual online",
  hasOnMachineInstructions: "On-machine instructions", hasAngleReference: "Angle reference",
  hasSpringbackGuidance: "Springback / overbend guidance", rotationAid: "Rotation aid", quickDieChange: "Quick die change",
  hasMfrYoutubeModelContent: "Official model video",
  maxCapacity: "Max diameter (OD)", bendAngle: "Max bend angle",
  wallThicknessCapacity: "Wall thickness (1.75\" DOM)", wallThicknessPublishedAtOD: "Wall figure published at OD (carried down)",
  materials: "Materials compatibility",
  dieShapes: "Die shapes", yearsInBusiness: "Years in business",
  hasPowerUpgradePath: "Power upgrade path", lengthStop: "Length stop",
  rotationIndexing: "Rotation indexing", angleMeasurement: "Angle measurement",
  autoStop: "Auto stop", thickWallUpgrade: "Thick-wall tooling",
  thinWallUpgrade: "Thin-wall tooling", wiperDieSupport: "Wiper die support",
  mandrel: "Mandrel option", sBendCapability: "S-bend capability", sBendMinStraight: "Min straight between S-bends",
  usaClaim: "USA manufacturing claim", usaClaimReason: "Why this claim tier",
  discloseFrame: "Frame origin",
  discloseDies: "Dies origin", discloseHydraulics: "Hydraulic/power origin",
  discloseMotor: "Pump/motor origin", discloseControls: "Controls origin",
  singleSourceSystemTier: "Single-source system", warrantyTier: "Warranty",
};
