import type { ComboboxOption } from "@/components/ui/combobox";
import type { MobilityLevel, StationCatalogItem, TrainCatalogItem } from "@/types/api";

/**
 * Reference timetable choices for Trip Setup form selectors.
 * Submitted trips are always evaluated by the live backend API.
 */
export const TRAIN_1_OPTIONS: TrainCatalogItem[] = [
  {
    number: "12002",
    name: "Bhopal Shatabdi Express",
    corridor: "New Delhi → Agra / Gwalior",
    defaultTime: "08:05",
    platform: "PF 2",
  },
  {
    number: "12952",
    name: "Mumbai Tejas Rajdhani",
    corridor: "New Delhi → Vadodara / Mumbai",
    defaultTime: "16:55",
    platform: "PF 3",
  },
  {
    number: "22436",
    name: "Vande Bharat Express",
    corridor: "New Delhi → Kanpur / Prayagraj",
    defaultTime: "06:00",
    platform: "PF 1",
  },
  {
    number: "12302",
    name: "Howrah Rajdhani Express",
    corridor: "New Delhi → Kanpur / Gaya",
    defaultTime: "16:50",
    platform: "PF 5",
  },
  {
    number: "12418",
    name: "Prayagraj Express",
    corridor: "New Delhi → Kanpur Central",
    defaultTime: "22:10",
    platform: "PF 4",
  },
];

export const TRAIN_2_OPTIONS: TrainCatalogItem[] = [
  {
    number: "22416",
    name: "Vande Bharat Connecting",
    corridor: "Kanpur Central → Varanasi",
    defaultTime: "08:45",
    platform: "PF 7",
  },
  {
    number: "12452",
    name: "Shram Shakti Express",
    corridor: "Kanpur Central → Lucknow",
    defaultTime: "08:30",
    platform: "PF 6",
  },
  {
    number: "12004",
    name: "Lucknow Swarna Shatabdi",
    corridor: "Kanpur Central → Lucknow Jn",
    defaultTime: "11:40",
    platform: "PF 1",
  },
  {
    number: "12954",
    name: "August Kranti Rajdhani",
    corridor: "Vadodara → Surat / Mumbai",
    defaultTime: "05:15",
    platform: "PF 4",
  },
  {
    number: "12138",
    name: "Punjab Mail",
    corridor: "Agra Cantt → Jhansi / Bhopal",
    defaultTime: "08:50",
    platform: "PF 3",
  },
];

export const INTERCHANGE_STATIONS: StationCatalogItem[] = [
  { code: "CNB", name: "Kanpur Central", region: "North Central Fog Corridor" },
  { code: "AGC", name: "Agra Cantt", region: "Yamuna Fog Belt" },
  { code: "BRC", name: "Vadodara Jn", region: "Western Trunk" },
  { code: "GZB", name: "Ghaziabad Jn", region: "NCR Winter Zone" },
  { code: "PRYJ", name: "Prayagraj Jn", region: "Gangetic Plain" },
  { code: "LKO", name: "Lucknow Charbagh", region: "Awadh Corridor" },
];

export const TRAIN_1_COMBOBOX_OPTIONS: ComboboxOption[] = TRAIN_1_OPTIONS.map((t) => ({
  value: t.number,
  label: `${t.number} · ${t.name}`,
  sublabel: t.corridor,
  badge: `Arr ${t.defaultTime}`,
  keywords: [t.number, t.name, t.corridor],
}));

export const TRAIN_2_COMBOBOX_OPTIONS: ComboboxOption[] = TRAIN_2_OPTIONS.map((t) => ({
  value: t.number,
  label: `${t.number} · ${t.name}`,
  sublabel: t.corridor,
  badge: `Dep ${t.defaultTime}`,
  keywords: [t.number, t.name, t.corridor],
}));

export const STATION_COMBOBOX_OPTIONS: ComboboxOption[] = INTERCHANGE_STATIONS.map((s) => ({
  value: s.code,
  label: `${s.name} (${s.code})`,
  sublabel: s.region,
  badge: s.code,
  keywords: [s.code, s.name, s.region],
}));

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

export const DEMO_TRIP_PRESETS = {
  SAFE_JOURNEY: {
    label: "Safe Journey",
    train_1: "22436",
    train_2: "12004",
    interchange_station: "CNB",
    scheduled_arrival: "10:15",
    scheduled_departure: "11:40",
    mobility_level: "SOLO" as MobilityLevel,
  },
  FOG_DEGRADATION: {
    label: "Fog Degradation",
    train_1: "12002",
    train_2: "12452",
    interchange_station: "CNB",
    scheduled_arrival: "08:05",
    scheduled_departure: "08:30",
    mobility_level: "HEAVY_LUGGAGE" as MobilityLevel,
  },
};
