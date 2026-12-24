import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BackendStationSummary, RouteStop } from "@/api/kernelraise";
import { NotificationPopover, type NotificationItem } from "@/components/ui/notification-popover";
import { useAppMode } from "@/context/AppModeContext";
import {
  formatVisibilityLabel,
  haversineKm,
  type HyperLocalWeather,
  type LiveTrainPosition,
} from "@/lib/liveTrainTracker";
import { triggerHaptic } from "@/lib/nativeBridge";
import { resolveStationDisplayName } from "@/lib/railCopy";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface RealRailMapProps {
  activeStationCode: string;
  activeStationName?: string | null;
  status: RiskStatus;
  inFogCorridor: boolean;
  trainLabel?: string;
  train1No?: string;
  train1Name?: string;
  train2No?: string;
  train2Name?: string;
  t1Live?: LiveTrainPosition | null;
  t2Live?: LiveTrainPosition | null;
  t1Weather?: HyperLocalWeather | null;
  t2Weather?: HyperLocalWeather | null;
  delay1Min?: number | null;
  delay2Min?: number | null;
  trainLocation?: { lat?: number | null; lon?: number | null; currentStation?: string } | null;
  train1Route?: RouteStop[];
  train2Route?: RouteStop[];
  stations?: BackendStationSummary[];
  walkMins?: number | null;
  platformFrom?: string | null;
  platformTo?: string | null;
  remainingBufferMin?: number | null;
  visibilityMeters?: number | null;
  recenterSignal?: number;
  className?: string;
}

const CARTO_API_KEY =
  (import.meta.env.VITE_CARTO_API_KEY as string | undefined)?.trim() ?? "";
if (!CARTO_API_KEY) {
  console.warn(
    "[RealRailMap] VITE_CARTO_API_KEY is not set; falling back to OpenStreetMap tiles.",
  );
}
const OSM_FALLBACK_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const CARTO_DARK_TILES = CARTO_API_KEY
  ? `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${encodeURIComponent(CARTO_API_KEY)}`
  : OSM_FALLBACK_TILES;
const CARTO_VOYAGER_TILES = CARTO_API_KEY
  ? `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=${encodeURIComponent(CARTO_API_KEY)}`
  : OSM_FALLBACK_TILES;
const ESRI_IMAGERY_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const OPEN_RAILWAY_TILES = "https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png";

function statusColorHex(status: RiskStatus): string {
  if (status === "CRITICAL") return "#fb7185";
  if (status === "AT_RISK") return "#fbbf24";
  return "#34d399";
}

function statusPillLabel(status: RiskStatus): string {
  if (status === "CRITICAL") return "Critical";
  if (status === "AT_RISK") return "Tight";
  return "Safe";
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
  activeStationName,
  status,
  inFogCorridor,
  train1No = "T1",
  train1Name = "Inbound Express",
  train2No = "T2",
  train2Name = "Connecting Express",
  t1Live = null,
  t2Live = null,
  t1Weather = null,
  t2Weather = null,
  delay1Min = null,
  delay2Min = null,
  trainLocation = null,
  train1Route = [],
  train2Route = [],
  stations = [],
  walkMins = null,
  platformFrom = null,
  platformTo = null,
  remainingBufferMin = null,
  visibilityMeters = null,
  recenterSignal = 0,
  className,
}: RealRailMapProps) {
  const { isOps } = useAppMode();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const railLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const t1MarkerRef = useRef<L.Marker | null>(null);
  const t2MarkerRef = useRef<L.Marker | null>(null);
  const [showTracks, setShowTracks] = useState(true);
  const [mapStyle, setMapStyle] = useState<"dark" | "topo" | "sat">("dark");
  const [followMode, setFollowMode] = useState<"fit" | "t1" | "t2" | "free">("fit");
  const followModeRef = useRef<"fit" | "t1" | "t2" | "free">("fit");
  const initialFitKeyRef = useRef<string | null>(null);
  const isProgrammaticMoveRef = useRef(false);
  const prevT1PosRef = useRef<[number, number] | null>(null);
  const prevT2PosRef = useRef<[number, number] | null>(null);
  const animRafRef = useRef<number | null>(null);

  const updateFollowMode = (next: "fit" | "t1" | "t2" | "free") => {
    followModeRef.current = next;
    setFollowMode(next);
  };

  const stationDisplay = resolveStationDisplayName(activeStationCode, activeStationName);

  const hubCoords = useMemo(() => {
    const match = stations.find(
      (s) => s.stationCode.toUpperCase() === activeStationCode.toUpperCase(),
    );
    if (match && typeof match.lat === "number" && typeof match.lon === "number") {
      return [match.lat, match.lon] as [number, number];
    }
    return [22.5937, 78.9629] as [number, number];
  }, [stations, activeStationCode]);

  const trainCoords = useMemo<[number, number]>(() => {
    if (t1Live) return [t1Live.lat, t1Live.lng];
    if (
      trainLocation &&
      typeof trainLocation.lat === "number" &&
      typeof trainLocation.lon === "number"
    ) {
      return [trainLocation.lat, trainLocation.lon];
    }
    return hubCoords;
  }, [t1Live, trainLocation, hubCoords]);

  // Initialize Leaflet map once (never unmount on tab switches)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: hubCoords,
      zoom: 6,
      zoomControl: false,
      attributionControl: true,
    });

    const baseLayer = L.tileLayer(CARTO_DARK_TILES, {
      attribution: CARTO_API_KEY
        ? "&copy; CartoDB, &copy; OpenStreetMap"
        : "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 4,
    }).addTo(map);

    let fellBackToOsm = false;
    baseLayer.on("tileerror", () => {
      if (!fellBackToOsm) {
        fellBackToOsm = true;
        baseLayer.setUrl(OSM_FALLBACK_TILES);
      }
    });

    const railLayer = L.tileLayer(OPEN_RAILWAY_TILES, {
      attribution: "&copy; OpenRailwayMap",
      subdomains: "abc",
      maxZoom: 19,
      opacity: 0.72,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 4,
    });
    if (showTracks) {
      railLayer.addTo(map);
    }

    const overlayGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    baseLayerRef.current = baseLayer;
    railLayerRef.current = railLayer;
    overlayGroupRef.current = overlayGroup;

    map.on("dragstart", () => {
      if (!isProgrammaticMoveRef.current && followModeRef.current !== "free") {
        followModeRef.current = "free";
        setFollowMode("free");
      }
    });
    map.on("zoomstart", () => {
      if (!isProgrammaticMoveRef.current && followModeRef.current !== "free") {
        followModeRef.current = "free";
        setFollowMode("free");
      }
    });

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (el.offsetWidth > 0 && el.offsetHeight > 0) {
              map.invalidateSize();
            }
          })
        : null;
    resizeObserver?.observe(el);

    return () => {
      window.clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
      t1MarkerRef.current = null;
      t2MarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      railLayerRef.current = null;
      overlayGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile styles cleanly
  useEffect(() => {
    const oldBase = baseLayerRef.current;
    if (!oldBase) return;
    const url =
      mapStyle === "sat"
        ? ESRI_IMAGERY_TILES
        : mapStyle === "topo"
          ? CARTO_VOYAGER_TILES
          : CARTO_DARK_TILES;
    oldBase.setUrl(url);
  }, [mapStyle]);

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
    const pts: L.LatLngExpression[] = [hubCoords];
    if (t1Live) pts.push([t1Live.lat, t1Live.lng]);
    if (t2Live) pts.push([t2Live.lat, t2Live.lng]);
    for (const s of train1Route) {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) pts.push([s.lat, s.lng]);
    }
    for (const s of train2Route) {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) pts.push([s.lat, s.lng]);
    }
    if (pts.length > 0) return L.latLngBounds(pts);

    const hubPts: L.LatLngExpression[] = stations
      .filter((s) => typeof s.lat === "number" && typeof s.lon === "number")
      .map((s) => [s.lat as number, s.lon as number]);
    if (hubPts.length > 0) return L.latLngBounds(hubPts);
    return null;
  };

  // Draw glowing completed rail polyline, dashed white onward route, hub pin, and rotated pulsing train marker
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const glowColor = status === "SAFE" ? "#34d399" : "#fbbf24";

    // 1. Train 1 glowing solid polyline (outer glow + crisp inner core)
    const t1Pts: L.LatLngExpression[] = train1Route
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => [s.lat, s.lng]);
    if (t1Pts.length >= 2) {
      L.polyline(t1Pts, {
        color: glowColor,
        weight: 10,
        opacity: 0.24,
      }).addTo(group);
      L.polyline(t1Pts, {
        color: glowColor,
        weight: 4,
        opacity: 0.95,
      }).addTo(group);
    }

    // 2. Train 2 dashed white remaining route ahead
    const t2Pts: L.LatLngExpression[] = train2Route
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => [s.lat, s.lng]);
    if (t2Pts.length >= 2) {
      L.polyline(t2Pts, {
        color: mapStyle === "topo" ? "#0284c7" : "#ffffff",
        weight: 3,
        dashArray: "6 8",
        opacity: 0.85,
      }).addTo(group);
    }

    // 2b. Cross-terminal road/metro dotted connector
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
          color: "#fbbf24",
          weight: 3,
          dashArray: "3 7",
          opacity: 0.95,
        },
      ).addTo(group);
    }

    // 3. Stop markers
    const allStops = [...train1Route, ...train2Route];
    const seen = new Set<string>();
    for (const stop of allStops) {
      if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
      if (seen.has(stop.code)) continue;
      seen.add(stop.code);

      if (stop.code.toUpperCase() === activeStationCode.toUpperCase()) continue;

      const marker = L.circleMarker([stop.lat, stop.lng], {
        radius: 3.5,
        fillColor: "#0f172a",
        color: glowColor,
        weight: 1.5,
        fillOpacity: 1,
      });
      const labelHtml = `${escapeHtml(stop.name)} (${escapeHtml(stop.code)}) · Arr ${formatStopTime(stop.arrival)} · Dep ${formatStopTime(stop.departure)}`;
      marker.bindTooltip(labelHtml, { direction: "top", offset: [0, -6] });
      marker.addTo(group);
    }

    // 4. Interchange Hub pin (compact anchor dot with label neatly to the right, zIndex 500)
    const hubIcon = L.divIcon({
      className: "kr-hub-marker",
      html: `<div style="position:relative;display:flex;align-items:center;gap:5px;white-space:nowrap;">
        <span style="display:inline-flex;width:11px;height:11px;border-radius:9999px;background:#ffffff;border:2.5px solid #0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.28);"></span>
        <span style="padding:1px 6px;border-radius:9999px;font-family:var(--kr-font-mono,monospace);font-size:9px;font-weight:700;background:rgba(255,255,255,0.92);color:#334155;box-shadow:0 2px 6px rgba(0,0,0,0.2);transform:translate(10px, 0);">${escapeHtml(activeStationCode)}</span>
      </div>`,
      iconSize: [12, 12],
      iconAnchor: [6, 6],
    });
    L.marker(hubCoords, { icon: hubIcon, zIndexOffset: 500 }).addTo(group);

    const journeyKey = `${activeStationCode}-${train1No}-${train2No}`;
    if (followModeRef.current === "fit" && initialFitKeyRef.current !== journeyKey) {
      initialFitKeyRef.current = journeyKey;
      const bounds = computeBounds();
      isProgrammaticMoveRef.current = true;
      const isMobile = typeof window !== "undefined" && window.innerWidth < 1024;
      if (bounds) {
        map.fitBounds(bounds, {
          paddingTopLeft: isMobile ? [36, 110] : [40, 120],
          paddingBottomRight: isMobile ? [36, 340] : [40, 180],
          maxZoom: 11,
          animate: true,
        });
      } else {
        map.setView(hubCoords, 7, { animate: true });
      }
      window.setTimeout(() => {
        isProgrammaticMoveRef.current = false;
      }, 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStationCode, train1No, train2No, status, inFogCorridor, train1Route, train2Route, stations, isOps, hubCoords, mapStyle]);

  // Smoothly update dual live train markers (T1 Inbound & T2 Connecting) without redrawing routes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const buildTrainIcon = (
      colorHex: string,
      bearing: number,
      badge: string,
      labelPosition: "top" | "bottom" | "top-left" | "bottom-right" = "top",
      anchorShift: [number, number] = [0, 0],
    ) => {
      const badgePosStyle =
        labelPosition === "top-left"
          ? "top:-18px;right:12px;"
          : labelPosition === "bottom-right"
            ? "top:6px;left:36px;"
            : labelPosition === "bottom"
              ? "bottom:-16px;left:50%;transform:translateX(-50%);"
              : "top:-16px;left:50%;transform:translateX(-50%);";
      return L.divIcon({
        className: "kr-train-marker",
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;">
          <span class="motion-safe:animate-ping" style="position:absolute;inset:0;border-radius:9999px;background:${colorHex};opacity:0.32;"></span>
          <span style="position:relative;display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:${colorHex};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.35);transform:rotate(${Math.round(bearing)}deg);">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true"><path d="M12 2L19 21L12 17L5 21L12 2Z"/></svg>
          </span>
          <span style="position:absolute;${badgePosStyle}padding:1px 5px;border-radius:9999px;background:#0f172a;color:#ffffff;font-size:9px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${escapeHtml(badge)}</span>
        </div>`,
        iconSize: [34, 34],
        iconAnchor: [17 - anchorShift[0], 17 - anchorShift[1]],
      });
    };

    const t1Pos: [number, number] = t1Live ? [t1Live.lat, t1Live.lng] : trainCoords;
    const t1Bearing = t1Live?.headingDeg ?? 45;
    const t1Color = statusColorHex(status);
    const t1DelayTxt =
      typeof delay1Min === "number" && delay1Min > 0 ? `+${delay1Min}m` : "On time";
    const t1VisTxt = t1Weather
      ? ` · ${formatVisibilityLabel(t1Weather.visibilityMeters)} ${t1Weather.conditionLabel}`
      : "";
    const t1Section = t1Live?.crossingSection
      ? `<br/><span style="color:#0e7490;font-weight:600">Crossing ${escapeHtml(t1Live.crossingSection)}</span>`
      : "";
    const t1Tooltip = `<strong>T1 · ${escapeHtml(train1No)} · ${escapeHtml(train1Name)}</strong>${t1Section}<br/>${Math.round(t1Live?.speedKmh ?? 64)} km/h · ${escapeHtml(t1DelayTxt)}${escapeHtml(t1VisTxt)}<br/><span style="color:#64748b">LIVE ${escapeHtml(t1Live?.lastUpdated ?? "")}</span>`;

    const t1Z = followMode === "t1" ? 1000 : 900;
    const t2Z = followMode === "t2" ? 1000 : 800;

    const startT1 = prevT1PosRef.current ?? t1Pos;
    const t2Target: [number, number] | null = t2Live ? [t2Live.lat, t2Live.lng] : null;
    const startT2 = t2Target ? (prevT2PosRef.current ?? t2Target) : null;

    const overlapAtHub =
      (t2Target !== null && haversineKm(t1Pos[0], t1Pos[1], t2Target[0], t2Target[1]) < 0.8) ||
      haversineKm(t1Pos[0], t1Pos[1], hubCoords[0], hubCoords[1]) < 0.8;
    const t1LabelPos = overlapAtHub ? "top-left" : "top";
    const t1Shift: [number, number] = overlapAtHub ? [-10, -10] : [0, 0];
    const t2LabelPos = overlapAtHub ? "bottom-right" : "bottom";
    const t2Shift: [number, number] = overlapAtHub ? [10, 10] : [0, 0];

    if (!t1MarkerRef.current) {
      t1MarkerRef.current = L.marker(t1Pos, {
        icon: buildTrainIcon(t1Color, t1Bearing, `T1 · ${train1No}`, t1LabelPos, t1Shift),
        zIndexOffset: t1Z,
      })
        .bindTooltip(t1Tooltip, { direction: "top", offset: [-8, -16] })
        .addTo(map);
    } else {
      t1MarkerRef.current.setZIndexOffset(t1Z);
      t1MarkerRef.current.setIcon(
        buildTrainIcon(t1Color, t1Bearing, `T1 · ${train1No}`, t1LabelPos, t1Shift),
      );
      t1MarkerRef.current.setTooltipContent(t1Tooltip);
    }

    if (t2Live && t2Target) {
      const t2VisTxt = t2Weather
        ? ` · ${formatVisibilityLabel(t2Weather.visibilityMeters)} ${t2Weather.conditionLabel}`
        : "";
      const t2DelayTxt =
        typeof delay2Min === "number" && delay2Min > 0 ? `+${delay2Min}m` : "On time";
      const t2Section = t2Live.crossingSection
        ? `<br/><span style="color:#0284c7;font-weight:600">Crossing ${escapeHtml(t2Live.crossingSection)}</span>`
        : "";
      const t2Tooltip = `<strong>T2 · ${escapeHtml(train2No)} · ${escapeHtml(train2Name)}</strong>${t2Section}<br/>${Math.round(t2Live.speedKmh)} km/h · ${escapeHtml(t2DelayTxt)}${escapeHtml(t2VisTxt)}<br/><span style="color:#64748b">LIVE ${escapeHtml(t2Live.lastUpdated)}</span>`;

      if (!t2MarkerRef.current) {
        t2MarkerRef.current = L.marker(t2Target, {
          icon: buildTrainIcon("#0284C7", t2Live.headingDeg, `T2 · ${train2No}`, t2LabelPos, t2Shift),
          zIndexOffset: t2Z,
        })
          .bindTooltip(t2Tooltip, { direction: "bottom", offset: [8, 16] })
          .addTo(map);
      } else {
        t2MarkerRef.current.setZIndexOffset(t2Z);
        t2MarkerRef.current.setIcon(
          buildTrainIcon("#0284C7", t2Live.headingDeg, `T2 · ${train2No}`, t2LabelPos, t2Shift),
        );
        t2MarkerRef.current.setTooltipContent(t2Tooltip);
      }
    } else if (t2MarkerRef.current) {
      t2MarkerRef.current.remove();
      t2MarkerRef.current = null;
    }

    // Smooth requestAnimationFrame easing between telemetry updates (zero teleporting)
    if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
    const durationMs = 450;
    const t0 = performance.now();
    const step = (now: number) => {
      const raw = Math.min(1, (now - t0) / durationMs);
      const ease = 1 - Math.pow(1 - raw, 3);
      if (t1MarkerRef.current) {
        t1MarkerRef.current.setLatLng([
          startT1[0] + (t1Pos[0] - startT1[0]) * ease,
          startT1[1] + (t1Pos[1] - startT1[1]) * ease,
        ]);
      }
      if (t2MarkerRef.current && t2Target && startT2) {
        t2MarkerRef.current.setLatLng([
          startT2[0] + (t2Target[0] - startT2[0]) * ease,
          startT2[1] + (t2Target[1] - startT2[1]) * ease,
        ]);
      }
      if (raw < 1) {
        animRafRef.current = requestAnimationFrame(step);
      }
    };
    animRafRef.current = requestAnimationFrame(step);
    prevT1PosRef.current = t1Pos;
    prevT2PosRef.current = t2Target;

    if (followModeRef.current === "t2" && t2Target) {
      isProgrammaticMoveRef.current = true;
      map.panTo(t2Target, { animate: true });
      window.setTimeout(() => {
        isProgrammaticMoveRef.current = false;
      }, 350);
    } else if (followModeRef.current === "t1") {
      isProgrammaticMoveRef.current = true;
      map.panTo(t1Pos, { animate: true });
      window.setTimeout(() => {
        isProgrammaticMoveRef.current = false;
      }, 350);
    }
  }, [
    t1Live,
    t2Live,
    t1Weather,
    t2Weather,
    train1No,
    train1Name,
    train2No,
    train2Name,
    delay1Min,
    delay2Min,
    status,
    trainCoords,
    followMode,
  ]);

  // Recenter on live train when triggered by MeniscusTabBar Map click
  useEffect(() => {
    if (recenterSignal > 0 && mapRef.current) {
      const mode = followModeRef.current;
      if (mode === "t2" && t2Live) {
        mapRef.current.setView([t2Live.lat, t2Live.lng], Math.max(mapRef.current.getZoom(), 9), {
          animate: true,
        });
      } else if (mode === "t1") {
        mapRef.current.setView(trainCoords, Math.max(mapRef.current.getZoom(), 9), {
          animate: true,
        });
      } else {
        const b = computeBounds();
        if (b) {
          mapRef.current.fitBounds(b, {
            paddingTopLeft: [40, 120],
            paddingBottomRight: [40, 180],
            maxZoom: 11,
            animate: true,
          });
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleRecenterTrain = () => {
    const map = mapRef.current;
    if (!map) return;
    updateFollowMode("fit");
    const bounds = computeBounds();
    const isMobile = typeof window !== "undefined" && window.innerWidth < 1024;
    if (bounds) {
      map.fitBounds(bounds, {
        paddingTopLeft: isMobile ? [36, 110] : [40, 120],
        paddingBottomRight: isMobile ? [36, 340] : [40, 180],
        maxZoom: 11,
        animate: true,
      });
    } else {
      map.setView(hubCoords, 8, { animate: true });
    }
  };

  // 3-point visibility sparkline heights
  const visNorm =
    typeof visibilityMeters === "number"
      ? Math.max(20, Math.min(100, Math.round((visibilityMeters / 4000) * 100)))
      : 78;
  const sparkHeights = [
    Math.max(22, Math.min(95, visNorm + 14)),
    visNorm,
    Math.max(18, Math.min(95, visNorm - (inFogCorridor ? 16 : 4))),
  ];

  const countdownText =
    typeof remainingBufferMin === "number"
      ? remainingBufferMin > 0
        ? `${remainingBufferMin} mins left`
        : `${Math.abs(remainingBufferMin)} mins behind`
      : "Tracking live";

  const pfFrom = String(platformFrom ?? "1").replace(/^PF\s*/i, "");
  const pfTo = String(platformTo ?? "2").replace(/^PF\s*/i, "");
  const visState =
    typeof visibilityMeters === "number" && visibilityMeters < 600
      ? { label: "DENSE", textClass: "text-rose-700", barClass: "bg-rose-500", desc: `Dense fog at ${stationDisplay} right now.` }
      : inFogCorridor || (typeof visibilityMeters === "number" && visibilityMeters < 2000)
        ? { label: "HAZE", textClass: "text-amber-700", barClass: "bg-amber-500", desc: `Hazy visibility at ${stationDisplay} right now.` }
        : { label: "CLEAR", textClass: "text-emerald-700", barClass: "bg-emerald-500", desc: `Clear visibility at ${stationDisplay} right now.` };

  const notifications: NotificationItem[] = [
    {
      id: "walk",
      title: `Transfer Walk · PF ${pfFrom} → PF ${pfTo}`,
      description: `~${walkMins ?? 3} mins walk via concourse bridge.`,
      timestamp: "Platform guide",
      read: false,
      tone: "info",
    },
    {
      id: "visibility",
      title: `Visibility · ${visState.label}`,
      description: visState.desc,
      timestamp: "Live weather",
      read: false,
      tone: visState.label === "DENSE" ? "critical" : visState.label === "HAZE" ? "warning" : "info",
      rightSlot: (
        <div
          className="flex flex-col items-center gap-1 rounded-xl bg-slate-100/80 px-2 py-1"
          aria-label="Corridor visibility indicator"
        >
          <div className="flex h-3.5 items-end gap-0.5">
            {sparkHeights.map((h, i) => (
              <span
                key={i}
                className={cn("w-1 rounded-full", visState.barClass)}
                style={{ height: `${Math.max(25, h)}%` }}
              />
            ))}
          </div>
          <span className={cn("text-[9px] font-semibold uppercase tracking-wide leading-none", visState.textClass)}>
            {visState.label}
          </span>
        </div>
      ),
    },
    {
      id: "risk",
      title: `Connection Risk · ${statusPillLabel(status)}`,
      description:
        status === "CRITICAL"
          ? "High chance of missing your connecting train — check backup departures."
          : status === "AT_RISK"
            ? "Your transfer window is tight — keep bags ready before arrival."
            : "Your onward connection is tracking comfortably on time.",
      timestamp: countdownText,
      read: false,
      tone: status === "CRITICAL" ? "critical" : status === "AT_RISK" ? "warning" : "info",
    },
  ];

  const handleOpenTimeline = () => {
    window.dispatchEvent(new CustomEvent("fogline:sheet-snap", { detail: { snap: "half" } }));
    window.setTimeout(() => {
      document.getElementById("checkpoint-timeline")?.scrollIntoView({ behavior: "smooth" });
    }, 120);
  };

  return (
    <div
      className={cn(
        "relative h-full w-full overflow-hidden bg-slate-950",
        className,
      )}
    >
      {/* Top Map Overlay Controls (Single Flex Column, always 12px below header) */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-[1000] flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto">
            <NotificationPopover
              stationName={stationDisplay}
              status={status}
              notifications={notifications}
              onOpenTimeline={handleOpenTimeline}
            />
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setMapStyle((prev) =>
                  prev === "dark" ? "topo" : prev === "topo" ? "sat" : "dark",
                )
              }
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-3 text-[11px] font-semibold text-slate-800 shadow-lg backdrop-blur-md transition-colors hover:bg-white"
            >
              <span>{mapStyle === "dark" ? "Dark" : mapStyle === "topo" ? "Topo" : "Satellite"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTracks((v) => !v)}
              aria-pressed={showTracks}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold shadow-lg backdrop-blur-md transition-colors",
                showTracks
                  ? "bg-white/95 text-[#0E7490]"
                  : "bg-slate-900/80 text-slate-200",
              )}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tracks</span>
            </button>
          </div>
        </div>

        {/* Mobile Camera Focus Pill (stacked cleanly below Row 1) */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 lg:hidden">
          <div
            role="group"
            aria-label="Camera follow target mobile"
            className="inline-flex items-center rounded-full border border-white/20 bg-slate-900/85 p-0.5 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur-md"
          >
            {(
              [
                { id: "fit", label: "Fit Both" },
                { id: "t1", label: `Follow ${train1No}` },
                { id: "t2", label: `Follow ${train2No}` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  updateFollowMode(opt.id);
                  const map = mapRef.current;
                  if (!map) return;
                  if (opt.id === "t1") {
                    map.setView(t1Live ? [t1Live.lat, t1Live.lng] : trainCoords, Math.max(map.getZoom(), 9), { animate: true });
                  } else if (opt.id === "t2" && t2Live) {
                    map.setView([t2Live.lat, t2Live.lng], Math.max(map.getZoom(), 9), { animate: true });
                  } else {
                    const b = computeBounds();
                    if (b) {
                      map.fitBounds(b, {
                        paddingTopLeft: [40, 120],
                        paddingBottomRight: [40, 180],
                        maxZoom: 11,
                        animate: true,
                      });
                    }
                  }
                }}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 whitespace-nowrap transition-colors",
                  followMode === opt.id
                    ? "bg-[#00B4D8] text-white"
                    : "text-slate-300 hover:text-white",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Real Interactive Leaflet Map */}
      <div
        ref={containerRef}
        aria-label="Live interactive railway corridor map"
        style={{ width: "100%", height: "100%" }}
        className="relative z-0 h-full w-full"
      />

      {/* Desktop Bottom-Left Countdown & Camera Focus Controls */}
      <div className="pointer-events-auto absolute bottom-4 left-3 z-[1000] hidden flex-wrap items-center gap-2 lg:flex">
        <div className="hidden items-center gap-1.5 rounded-full bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md lg:inline-flex">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: statusColorHex(status) }}
            aria-hidden="true"
          />
          <span>{countdownText}</span>
        </div>

        <div
          role="group"
          aria-label="Camera follow target"
          className="inline-flex items-center rounded-full border border-white/20 bg-slate-900/85 p-0.5 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur-md"
        >
          {(
            [
              { id: "fit", label: "Fit Both" },
              { id: "t1", label: `Follow ${train1No}` },
              { id: "t2", label: `Follow ${train2No}` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                triggerHaptic("light");
                updateFollowMode(opt.id);
                const map = mapRef.current;
                if (!map) return;
                if (opt.id === "t1") {
                  map.setView(t1Live ? [t1Live.lat, t1Live.lng] : trainCoords, Math.max(map.getZoom(), 9), { animate: true });
                } else if (opt.id === "t2" && t2Live) {
                  map.setView([t2Live.lat, t2Live.lng], Math.max(map.getZoom(), 9), { animate: true });
                } else {
                  const b = computeBounds();
                  if (b) {
                    map.fitBounds(b, {
                      paddingTopLeft: [40, 120],
                      paddingBottomRight: [40, 180],
                      maxZoom: 11,
                      animate: true,
                    });
                  }
                }
              }}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 whitespace-nowrap transition-colors",
                followMode === opt.id
                  ? "bg-[#00B4D8] text-white"
                  : "text-slate-300 hover:text-white",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Floating Right-Edge Circular Map Controls (+, -, Recenter Train) */}
      <div
        role="group"
        aria-label="Map controls"
        className="absolute right-3 bottom-16 z-20 flex flex-col gap-2 lg:bottom-4"
      >
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in map"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/95 text-slate-800 shadow-lg backdrop-blur-md transition-transform hover:scale-105"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out map"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/95 text-slate-800 shadow-lg backdrop-blur-md transition-transform hover:scale-105"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleRecenterTrain}
          aria-label="Recenter train on map"
          title="Recenter Train"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-slate-900 text-white shadow-lg transition-transform hover:scale-105"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
