"use client";

import Bend3D from "./Bend3D";
import BenderLineup from "./BenderLineup";
import HomeHero from "./HomeHero";
import type { HeroModel } from "../lib/heroPick";

/** The hero with the 3D bender and the bar for every machine. On trial at /alt. */
export default function HomeHero3D({ models }: { models: HeroModel[] }) {
  return <HomeHero models={models} Tube={Bend3D} above={(pick) => <BenderLineup models={models} {...pick} />} note=" Red is metal being stretched, blue is metal being squeezed. The color fades once that part is bent." />;
}
