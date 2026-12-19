import { LocateFixed, Minus, Plus } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import type { BackendStationSummary } from "@/api/kernelraise";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface CorridorMapSvgProps {
  activeStationCode: string;
  originCode?: string;
  destinationCode?: string;
  status: RiskStatus;
  inFogCorridor: boolean;
  trainLabel?: string;
  trainLocation?: { lat?: number | null; lon?: number | null } | null;
  className?: string;
  stations?: BackendStationSummary[];
}

const VIEW_W = 800;
const VIEW_H = 520;
const PAD_X = 86;
const PAD_Y = 58;

const MIN_LAT = 12.2;
const MAX_LAT = 29.6;
const MIN_LON = 72.2;
const MAX_LON = 89.4;

function projectLatLon(lat: number, lon: number): { x: number; y: number } {
  const nx = (lon - MIN_LON) / (MAX_LON - MIN_LON);
  const ny = (MAX_LAT - lat) / (MAX_LAT - MIN_LAT);
  return {
    x: Math.round((PAD_X + nx * (VIEW_W - PAD_X * 2)) * 10) / 10,
    y: Math.round((PAD_Y + ny * (VIEW_H - PAD_Y * 2)) * 10) / 10,
  };
}

export function CorridorMapSvg({
  activeStationCode,
  originCode,
  destinationCode,
  status,
  inFogCorridor,
  trainLabel,
  trainLocation = null,
  className,
  stations = [],
}: CorridorMapSvgProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const stationPoints = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; region: string; x: number; y: number; lat: number; lon: number }
    >();
    for (const st of stations) {
      if (typeof st.lat !== "number" || typeof st.lon !== "number") continue;
      const pt = projectLatLon(st.lat, st.lon);
      map.set(st.stationCode, {
        code: st.stationCode,
        name: st.stationName,
        region: "Backend station",
        lat: st.lat,
        lon: st.lon,
        ...pt,
      });
    }
    return map;
  }, [stations]);

  const activeStation =
    stationPoints.get(activeStationCode) ?? Array.from(stationPoints.values())[0];
  const originStation = originCode ? stationPoints.get(originCode) ?? activeStation : activeStation;
  const destStation =
    destinationCode ? stationPoints.get(destinationCode) ?? activeStation : activeStation;

  // Position active train strictly from backend trainLocation (fallback to station coordinates)
  const trainPoint = useMemo(() => {
    if (
      trainLocation &&
      typeof trainLocation.lat === "number" &&
      typeof trainLocation.lon === "number"
    ) {
      const clampedLat = Math.min(MAX_LAT, Math.max(MIN_LAT, trainLocation.lat));
      const clampedLon = Math.min(MAX_LON, Math.max(MIN_LON, trainLocation.lon));
      return projectLatLon(clampedLat, clampedLon);
    }
    if (!originStation || !activeStation || originStation.code === activeStation.code) {
      return activeStation;
    }
    return {
      x: originStation.x + (activeStation.x - originStation.x) * 0.72,
      y: originStation.y + (activeStation.y - originStation.y) * 0.72,
    };
  }, [trainLocation, originStation, activeStation]);

  const statusColor =
    status === "CRITICAL"
      ? "var(--kr-critical)"
      : status === "AT_RISK"
        ? "var(--kr-at-risk)"
        : "var(--kr-safe)";

  const handleZoomIn = () => setZoom((z) => Math.min(2.2, Math.round((z + 0.25) * 100) / 100));
  const handleZoomOut = () => setZoom((z) => Math.max(0.85, Math.round((z - 0.25) * 100) / 100));
  const handleFitRoute = () => {
    if (!activeStation) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    if (zoom === 1 && pan.x === 0 && pan.y === 0) {
      // Focus softly around the active station
      setZoom(1.35);
      setPan({
        x: Math.round((VIEW_W / 2 - activeStation.x) * 0.45),
        y: Math.round((VIEW_H / 2 - activeStation.y) * 0.45),
      });
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)]",
        className,
      )}
    >
      {/* Top-left lightweight map legend */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] backdrop-blur-xs">
          {stations.length > 0 ? `${stations.length}-Hub Rail Corridor` : "Live Rail Corridor"}
        </span>
        {inFogCorridor ? (
          <span className="rounded-full border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--kr-at-risk)] backdrop-blur-xs">
            Fog Zone Active
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={`Interactive 2D SVG corridor map centered on ${activeStation?.code ?? (activeStationCode || "Corridor")}`}
        className="h-full w-full select-none"
      >
        <defs>
          <radialGradient id="kr-fog-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
            <stop offset="60%" stopColor="var(--accent)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
          <pattern id="kr-map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="var(--border)"
              strokeWidth="0.6"
              strokeOpacity="0.45"
            />
          </pattern>
        </defs>

        <rect width={VIEW_W} height={VIEW_H} fill="url(#kr-map-grid)" />

        <g
          transform={`translate(${VIEW_W / 2 + pan.x}, ${VIEW_H / 2 + pan.y}) scale(${zoom}) translate(${-VIEW_W / 2}, ${-VIEW_H / 2})`}
        >
          {/* Fog-zone halo when inFogCorridor is true */}
          {inFogCorridor && activeStation ? (
            <circle
              cx={activeStation.x}
              cy={activeStation.y}
              r={74}
              fill="url(#kr-fog-halo)"
            />
          ) : null}

          {/* Active route line (origin -> active -> destination) */}
          {originStation && activeStation ? (
            <line
              x1={originStation.x}
              y1={originStation.y}
              x2={activeStation.x}
              y2={activeStation.y}
              stroke="var(--accent)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={reduceMotion ? undefined : "8 6"}
            >
              {!reduceMotion ? (
                <animate
                  attributeName="stroke-dashoffset"
                  from="28"
                  to="0"
                  dur="2s"
                  repeatCount="indefinite"
                />
              ) : null}
            </line>
          ) : null}

          {activeStation && destStation && destStation.code !== activeStation.code ? (
            <line
              x1={activeStation.x}
              y1={activeStation.y}
              x2={destStation.x}
              y2={destStation.y}
              stroke="var(--action)"
              strokeWidth="2.5"
              strokeDasharray="5 5"
              strokeOpacity="0.85"
            />
          ) : null}

          {/* 9 Seeded Station Nodes */}
          {Array.from(stationPoints.values()).map((st) => {
            const isActive = st.code === activeStation?.code;
            const isOnRoute = st.code === originStation?.code || st.code === destStation?.code;
            return (
              <g key={st.code} transform={`translate(${st.x}, ${st.y})`}>
                {isActive ? (
                  <circle
                    r={13}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeOpacity="0.65"
                  />
                ) : null}
                <circle
                  r={isActive ? 6.5 : isOnRoute ? 5 : 4}
                  fill={isActive ? "var(--action)" : "var(--surface)"}
                  stroke={isActive || isOnRoute ? "var(--accent)" : "var(--text-muted)"}
                  strokeWidth={isActive ? 2.5 : 2}
                />
                <text
                  x={st.code === "GZB" ? 12 : st.code === "NDLS" ? -8 : 0}
                  y={st.code === "GZB" ? 4 : st.code === "NDLS" ? -12 : 16}
                  textAnchor={st.code === "GZB" ? "start" : st.code === "NDLS" ? "end" : "middle"}
                  fill={isActive ? "var(--text)" : "var(--text-muted)"}
                  fontSize={isActive ? "12" : "10.5"}
                  fontWeight={isActive ? "700" : "600"}
                  style={{ fontFamily: "var(--kr-font-mono)" }}
                >
                  {st.code}
                </text>
              </g>
            );
          })}

          {/* Pulsing Active Train Marker */}
          {trainPoint ? (
            <g transform={`translate(${trainPoint.x}, ${trainPoint.y})`}>
              {!reduceMotion ? (
                <circle r={12} fill={statusColor} fillOpacity="0.22">
                  <animate
                    attributeName="r"
                    values="8;16;8"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="fill-opacity"
                    values="0.35;0.05;0.35"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                </circle>
              ) : null}
              <circle
                r={6}
                fill={statusColor}
                stroke="var(--surface)"
                strokeWidth="2"
              />
              {trainLabel ? (
                <g transform="translate(10, -14)">
                  <rect
                    x="0"
                    y="-10"
                    width={Math.max(54, trainLabel.length * 7 + 12)}
                    height="18"
                    rx="6"
                    fill="var(--surface)"
                    stroke="var(--border)"
                    strokeWidth="1"
                  />
                  <text
                    x="6"
                    y="2"
                    fill="var(--text)"
                    fontSize="10"
                    fontWeight="700"
                    style={{ fontFamily: "var(--kr-font-mono)" }}
                  >
                    {trainLabel}
                  </text>
                </g>
              ) : null}
            </g>
          ) : null}
        </g>
      </svg>

      {/* Bottom-right Zoom & Fit Route Controls */}
      <div
        role="group"
        aria-label="Map zoom controls"
        className="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/95 p-1 shadow-[var(--kr-shadow-card)] backdrop-blur-xs"
      >
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in map"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] text-[var(--text)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out map"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] text-[var(--text)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleFitRoute}
          aria-label="Fit route"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11px] font-semibold text-[var(--action)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Fit Route</span>
        </button>
      </div>
    </div>
  );
}
