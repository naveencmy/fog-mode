import type { MobilityLevel } from "@/types/api";

export interface MobilityCardSpec {
  level: MobilityLevel;
  title: string;
  description: string;
  multiplier: string;
}

export const MOBILITY_LEVELS: MobilityCardSpec[] = [
  {
    level: "SOLO",
    title: "Solo",
    description: "Standard mobility.",
    multiplier: "1.0x",
  },
  {
    level: "HEAVY_LUGGAGE",
    title: "Heavy Luggage",
    description: "Additional walking and transfer requirement.",
    multiplier: "1.3x",
  },
  {
    level: "ELDERLY_WHEELCHAIR",
    title: "Elderly / Wheelchair",
    description: "Assisted mobility requirement.",
    multiplier: "1.8x",
  },
];
