export interface CorridorThemeConfig {
  id: string;
  stationCore: {
    heritageAccent: string;
    roofTrim: string;
    colonialArches: boolean;
  };
  trackCorridor: {
    roadSurface: string;
    curbTint: string;
  };
  urbanPerimeter: {
    buildingPalette: string[];
    glassTint: string;
    treeCanopy: string;
  };
  weatherAtmosphere: {
    skyTop: string;
    skyMid: string;
    skyHorizon: string;
    fogNear: number;
    fogFar: number;
  };
}

const DEFAULT_URBAN_THEME: CorridorThemeConfig = {
  id: "indian-rail-urban",
  stationCore: {
    heritageAccent: "#C26D53",
    roofTrim: "#64748B",
    colonialArches: false,
  },
  trackCorridor: {
    roadSurface: "#64748B",
    curbTint: "#CBD5E1",
  },
  urbanPerimeter: {
    buildingPalette: ["#E8DFD1", "#D6B4A2", "#CBBBA6", "#CBD5E1"],
    glassTint: "#7DA0B4",
    treeCanopy: "#4D8B55",
  },
  weatherAtmosphere: {
    skyTop: "#8EC5F0",
    skyMid: "#CFE8FA",
    skyHorizon: "#E8F4F8",
    fogNear: 120,
    fogFar: 275,
  },
};

const HERITAGE_COASTAL_THEME: CorridorThemeConfig = {
  ...DEFAULT_URBAN_THEME,
  id: "mas-coastal-heritage",
  stationCore: {
    heritageAccent: "#B84A39",
    roofTrim: "#E2E8F0",
    colonialArches: true,
  },
  urbanPerimeter: {
    buildingPalette: ["#EFE4D4", "#C86D58", "#D9C3AE", "#CBD5E1"],
    glassTint: "#6E98AE",
    treeCanopy: "#3E7B48",
  },
};

const NORTHERN_FOG_THEME: CorridorThemeConfig = {
  ...DEFAULT_URBAN_THEME,
  id: "northern-fog-corridor",
  stationCore: {
    heritageAccent: "#B87A56",
    roofTrim: "#94A3B8",
    colonialArches: false,
  },
  weatherAtmosphere: {
    skyTop: "#A5C7DE",
    skyMid: "#D5E5F0",
    skyHorizon: "#E6EEF4",
    fogNear: 105,
    fogFar: 235,
  },
};

export function resolveCorridorTheme(stationCode?: string): CorridorThemeConfig {
  const code = (stationCode ?? "").trim().toUpperCase();
  if (code === "MAS" || code === "MS" || code === "TBM") {
    return HERITAGE_COASTAL_THEME;
  }
  if (code === "PRYJ" || code === "CNB" || code === "NDLS" || code === "LKO" || code === "AGC") {
    return NORTHERN_FOG_THEME;
  }
  return DEFAULT_URBAN_THEME;
}

