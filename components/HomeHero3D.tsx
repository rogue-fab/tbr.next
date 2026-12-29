"use client";

import Bend3D from "./Bend3D";
import BenderLineup from "./BenderLineup";
import HomeHero from "./HomeHero";
import type { HeroModel } from "../lib/heroPick";

/** The hero with the 3D bender. `lineup` adds a bar for every machine, on trial at /alt. */
export default function HomeHero3D({ models, lineup }: { models: HeroModel[]; lineup?: boolean }) {
  return <HomeHero models={models} Tube={Bend3D} above={lineup ? (pick) => <BenderLineup models={models} {...pick} /> : undefined} note=" Red is metal being stretched, blue is metal being squeezed. The color fades once that part is bent." />;
}
