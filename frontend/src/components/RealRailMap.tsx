import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BackendStationSummary, RouteStop } from "@/api/kernelraise";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface RealRailMapProps {
  activeStationCode: string;
  status: RiskStatus;
  inFogCorridor: boolean;
  trainLabel?: string;
  trainLocation?: { lat?: number | null; lon?: number | null; currentStation?: string } | null;
  train1Route?: RouteStop[];
  train2Route?: RouteStop[];
  stations?: BackendStationSummary[];
  className?: string;
}

const ESRI_TOPO_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}";
const ESRI_IMAGERY_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const OPEN_RAILWAY_TILES = "https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png";

function statusColorHex(status: RiskStatus): string {
  if (status === "CRITICAL") return "#dc2626";
  if (status === "AT_RISK") return "#d97706";
  return "#059669";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatStopTime(value: string | null | undefined): string {
  if (!value) return "--:--";
  const m = value.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : value.trim();
}

export function RealRailMap({
  activeStationCode,
  status,
  inFogCorridor,
  trainLabel,
  trainLocation = null,
  train1Route = [],
  train2Route = [],
  stations = [],
  className,
}: RealRailMapProps) {
  const { isOps } = useAppMode();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const railLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const [showTracks, setShowTracks] = useState(true);
  const [satellite, setSatellite] = useState(false);

  const hubCoords = useMemo(() => {
    const match = stations.find(
      (s) => s.stationCode.toUpperCase() === activeStationCode.toUpperCase(),
    );
    if (match && typeof match.lat === "number" && typeof match.lon === "number") {
      return [match.lat, match.lon] as [number, number];
    }
    return [22.5937, 78.9629] as [number, number];
  }, [stations, activeStationCode]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: hubCoords,
      zoom: 6,
      zoomControl: false,
      attributionControl: true,
    });

    const baseLayer = L.tileLayer(satellite ? ESRI_IMAGERY_TILES : ESRI_TOPO_TILES, {
      attribution: "&copy; Esri, &copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const railLayer = L.tileLayer(OPEN_RAILWAY_TILES, {
      attribution: "&copy; OpenRailwayMap",
      subdomains: "abc",
      maxZoom: 19,
      opacity: 0.75,
    });
    if (showTracks) {
      railLayer.addTo(map);
    }

    const overlayGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    baseLayerRef.current = baseLayer;
    railLayerRef.current = railLayer;
    overlayGroupRef.current = overlayGroup;

    // Ensure proper sizing inside responsive grid / sheet containers
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      railLayerRef.current = null;
      overlayGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Esri World Topo Map and Esri World Imagery (Satellite)
  useEffect(() => {
    const map = mapRef.current;
    const oldBase = baseLayerRef.current;
    if (!map || !oldBase) return;
    oldBase.setUrl(satellite ? ESRI_IMAGERY_TILES : ESRI_TOPO_TILES);
  }, [satellite]);

  // Toggle OpenRailwayMap track overlay
  useEffect(() => {
    const map = mapRef.current;
    const railLayer = railLayerRef.current;
    if (!map || !railLayer) return;
    if (showTracks) {
      if (!map.hasLayer(railLayer)) railLayer.addTo(map);
    } else if (map.hasLayer(railLayer)) {
      map.removeLayer(railLayer);
    }
  }, [showTracks]);

  const computeBounds = (): L.LatLngBounds | null => {
    const pts: L.LatLngExpression[] = [];
    for (const s of train1Route) {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) pts.push([s.lat, s.lng]);
    }
    for (const s of train2Route) {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) pts.push([s.lat, s.lng]);
    }
    if (
      trainLocation &&
      typeof trainLocation.lat === "number" &&
      typeof trainLocation.lon === "number"
    ) {
      pts.push([trainLocation.lat, trainLocation.lon]);
    }
    if (pts.length > 0) return L.latLngBounds(pts);

    const hubPts: L.LatLngExpression[] = stations
      .filter((s) => typeof s.lat === "number" && typeof s.lon === "number")
      .map((s) => [s.lat as number, s.lon as number]);
    if (hubPts.length > 0) return L.latLngBounds(hubPts);
    return null;
  };

  // Draw real routes, stops, interchange hub pin, and live train marker
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const accentColor = isOps ? "#7DDDD6" : "#00658C";
    const onwardColor = isOps ? "#98BFC6" : "#4AC9D5";
    const riskHex = statusColorHex(status);

    // 1. Train 1 solid route polyline
    const t1Pts: L.LatLngExpression[] = train1Route
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => [s.lat, s.lng]);
    if (t1Pts.length >= 2) {
      L.polyline(t1Pts, {
        color: accentColor,
        weight: 4,
        opacity: 0.92,
      }).addTo(group);
    }

    // 2. Train 2 dashed onward polyline
    const t2Pts: L.LatLngExpression[] = train2Route
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => [s.lat, s.lng]);
    if (t2Pts.length >= 2) {
      L.polyline(t2Pts, {
        color: onwardColor,
        weight: 3,
        dashArray: "6 8",
        opacity: 0.85,
      }).addTo(group);
    }

    // 2b. Cross-terminal road/metro dotted connector (e.g., MS -> MAS)
    const lastT1 = train1Route[train1Route.length - 1];
    const firstT2 = train2Route[0];
    if (
      lastT1 &&
      firstT2 &&
      lastT1.code.toUpperCase() !== firstT2.code.toUpperCase() &&
      Number.isFinite(lastT1.lat) &&
      Number.isFinite(lastT1.lng) &&
      Number.isFinite(firstT2.lat) &&
      Number.isFinite(firstT2.lng)
    ) {
      L.polyline(
        [
          [lastT1.lat, lastT1.lng],
          [firstT2.lat, firstT2.lng],
        ],
        {
          color: "#f59e0b",
          weight: 3,
          dashArray: "3 7",
          opacity: 0.95,
        },
      )
        .bindTooltip(
          `City transfer: ${escapeHtml(lastT1.code)} → ${escapeHtml(firstT2.code)}`,
          { direction: "top" },
        )
        .addTo(group);
    }

    // 3. Clickable stop markers with popups/tooltips
    const allStops = [...train1Route, ...train2Route];
    const seen = new Set<string>();
    for (const stop of allStops) {
      if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
      if (seen.has(stop.code)) continue;
      seen.add(stop.code);

      const isHub = stop.code.toUpperCase() === activeStationCode.toUpperCase();
      if (isHub) continue;

      const marker = L.circleMarker([stop.lat, stop.lng], {
        radius: 4,
        fillColor: isOps ? "#0D3443" : "#FFFFFF",
        color: accentColor,
        weight: 1.5,
        fillOpacity: 1,
      });
      const labelHtml = `${escapeHtml(stop.name)} (${escapeHtml(stop.code)}) · Arr ${formatStopTime(stop.arrival)} · Dep ${formatStopTime(stop.departure)}`;
      marker.bindTooltip(labelHtml, { direction: "top", offset: [0, -6] });
      marker.bindPopup(labelHtml);
      marker.addTo(group);
    }

    // 4. Fallback hub station markers when no full route array is present
    if (allStops.length === 0) {
      for (const st of stations) {
        if (typeof st.lat !== "number" || typeof st.lon !== "number") continue;
        const isHub = st.stationCode.toUpperCase() === activeStationCode.toUpperCase();
        if (isHub) continue;
        L.circleMarker([st.lat, st.lon], {
          radius: 4,
          fillColor: isOps ? "#0D3443" : "#FFFFFF",
          color: accentColor,
          weight: 1.5,
          fillOpacity: 0.9,
        })
          .bindTooltip(`${escapeHtml(st.stationName)} (${escapeHtml(st.stationCode)})`, {
            direction: "top",
          })
          .addTo(group);
      }
    }

    // 5. Interchange Hub pin with pulsing ring + non-overlapping label offset
    const hubIcon = L.divIcon({
      className: "kr-hub-marker",
      html: `<div style="position:relative;display:flex;align-items:center;gap:6px;white-space:nowrap;">
        <span style="display:inline-flex;width:16px;height:16px;border-radius:9999px;background:${accentColor};border:2.5px solid #fff;box-shadow:0 0 0 ${inFogCorridor ? "8px rgba(125,221,214,0.28)" : "4px rgba(0,101,140,0.22)"};"></span>
        <span style="padding:2px 6px;border-radius:6px;font-family:var(--kr-font-mono,monospace);font-size:11px;font-weight:700;background:${isOps ? "#092B39" : "#FFFFFF"};color:${isOps ? "#F0F8F8" : "#102F46"};border:1px solid ${accentColor};box-shadow:0 1px 4px rgba(0,0,0,0.18);transform:translateY(-14px);">${escapeHtml(activeStationCode)}</span>
      </div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    L.marker(hubCoords, { icon: hubIcon, zIndexOffset: 500 }).addTo(group);

    // 6. Exact Live Train Marker pill colored by risk status
    const tLat =
      trainLocation && typeof trainLocation.lat === "number"
        ? trainLocation.lat
        : hubCoords[0];
    const tLon =
      trainLocation && typeof trainLocation.lon === "number"
        ? trainLocation.lon
        : hubCoords[1];
    if (trainLabel) {
      const trainIcon = L.divIcon({
        className: "kr-train-marker",
        html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:9999px;background:${riskHex};color:#ffffff;font-family:var(--kr-font-mono,monospace);font-size:11px;font-weight:700;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.28);transform:translate(8px, 8px);white-space:nowrap;">${escapeHtml(trainLabel)}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([tLat, tLon], { icon: trainIcon, zIndexOffset: 600 }).addTo(group);
    }

    const bounds = computeBounds();
    if (bounds) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12, animate: true });
    } else {
      map.setView(hubCoords, 7, { animate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStationCode, status, inFogCorridor, trainLabel, trainLocation, train1Route, train2Route, stations, isOps, hubCoords]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleFitRoute = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = computeBounds();
    if (bounds) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12, animate: true });
    } else {
      map.setView(hubCoords, 7, { animate: true });
    }
  };

  return (
    <div
      className={cn(
        "relative h-[240px] w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-mist)] sm:h-full sm:min-h-[260px] sm:rounded-[var(--kr-radius-card)]",
        className,
      )}
    >
      {/* Top-left Corridor Label */}
      <div className="pointer-events-none absolute top-3 left-3 z-[400] flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1 text-[11px] font-semibold text-[var(--text)] shadow-[var(--kr-shadow-card)] backdrop-blur-xs">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: statusColorHex(status) }}
          aria-hidden="true"
        />
        <span>Live Rail Corridor</span>
        {inFogCorridor ? (
          <span className="rounded-full bg-[var(--surface-mist)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)]">
            FOG
          </span>
        ) : null}
      </div>

      {/* Top-right Satellite & Tracks Layer Toggles */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSatellite((v) => !v)}
          aria-pressed={satellite}
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-[var(--kr-shadow-card)] backdrop-blur-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
            satellite
              ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text)]"
              : "border-[var(--border)] bg-[var(--surface)]/90 text-[var(--text-muted)]",
          )}
        >
          <span>{satellite ? "Satellite" : "Topo"}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowTracks((v) => !v)}
          aria-pressed={showTracks}
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-[var(--kr-shadow-card)] backdrop-blur-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
            showTracks
              ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--text)]"
              : "border-[var(--border)] bg-[var(--surface)]/90 text-[var(--text-muted)]",
          )}
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tracks</span>
        </button>
      </div>

      {/* Real Interactive Leaflet Map */}
      <div
        ref={containerRef}
        aria-label="Live interactive railway corridor map"
        className="h-full w-full"
      />

      {/* Bottom-right Zoom & Fit Route Controls */}
      <div
        role="group"
        aria-label="Map zoom controls"
        className="absolute right-3 bottom-3 z-[400] flex items-center gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface)]/95 p-1 shadow-[var(--kr-shadow-card)] backdrop-blur-xs"
      >
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in map"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] text-[var(--text)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out map"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] text-[var(--text)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleFitRoute}
          aria-label="Fit route"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-mist)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <LocateFixed className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
          <span>Fit Route</span>
        </button>
      </div>
    </div>
  );
}

