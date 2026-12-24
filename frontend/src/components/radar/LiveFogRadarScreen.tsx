import { motion, useDragControls, useReducedMotion, type PanInfo } from "framer-motion";
import {
  OctagonAlert,
  RefreshCw,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RealRailMap } from "@/components/RealRailMap";
import { ConnectionQaDeck } from "@/components/radar/ConnectionQaDeck";
import { MonitoredJourneysHub, type SavedJourneyRecord } from "@/components/radar/MonitoredJourneysHub";
import { RiskBreakdown } from "@/components/radar/RiskBreakdown";
import { TransferCheckpointScrubber } from "@/components/radar/TransferCheckpointScrubber";
const JunctionStationStory = lazy(() =>
  import("@/components/three/JunctionStationStory").then((m) => ({
    default: m.JunctionStationStory,
  })),
);
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RailLoader } from "@/components/ui/rail-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { useAppMode } from "@/context/AppModeContext";
import { COMMUTER_OFFLINE_MESSAGE } from "@/api/client";
import {
  fetchHyperLocalWeather,
  fetchNearestLocality,
  fetchRailSegmentsNear,
  formatVisibilityLabel,
  haversineKm,
  resolveExactLiveSection,
  resolveNearestSectionCode,
  snapPointToRail,
  type HyperLocalWeather,
  type RailSegment,
} from "@/lib/liveTrainTracker";
import { triggerHaptic } from "@/lib/nativeBridge";
import { buildNlpConclusion, formatTrainLabel, resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
import { cn } from "@/lib/utils";
import type { BackendStationSummary, BackendTripSummary } from "@/api/kernelraise";
import type { RawApiSnapshot, RiskAssessment, TripRecord } from "@/types/api";

export interface LiveFogRadarScreenProps {
  trip: TripRecord | null;
  risk: RiskAssessment | null;
  trips?: BackendTripSummary[];
  savedJourneys?: SavedJourneyRecord[];
  isLoadingCatalog?: boolean;
  catalogError?: string | null;
  recheckingId?: string | null;
  stations?: BackendStationSummary[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  isStale: boolean;
  lastLatencyMs?: number | null;
  secretsLoaded?: boolean | null;
  lastRawSnapshot?: RawApiSnapshot | null;
  previousRawSnapshot?: RawApiSnapshot | null;
  onRefresh: () => void;
  onSelectTrip?: (trip: BackendTripSummary) => void;
  onRecheckJourney?: (journey: SavedJourneyRecord) => void;
  onRemoveJourney?: (tripId: string) => void;
  onShowHub?: () => void;
  onGoToSetup: () => void;
  onOpenDemoControl: () => void;
  onOpenAboutTerms?: () => void;
  fallbackSection?: ReactNode;
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function buildGroundedExplanation(trip: TripRecord, risk: RiskAssessment, isOps: boolean): string {
  if (risk.explanation) return risk.explanation;

  const parts: string[] = [];
  if (risk.status === "SAFE") {
    parts.push(
      `Connection between Train ${trip.train_1} and Train ${trip.train_2} at ${trip.interchange_station} maintains a ${risk.remaining_buffer_min} min remaining buffer.`,
    );
  } else if (risk.status === "AT_RISK") {
    parts.push(
      `Your connection at ${trip.interchange_station} is at risk with ${risk.remaining_buffer_min} min of remaining buffer.`,
    );
  } else {
    parts.push(
      `Connection between Train ${trip.train_1} and Train ${trip.train_2} is critical (${risk.remaining_buffer_min} min buffer).`,
    );
  }

  if (risk.fog_velocity_kmh !== null) {
    parts.push(`Observed Train ${trip.train_1} fog-zone velocity is ${risk.fog_velocity_kmh} km/h.`);
  }
  if (risk.predicted_delay_min !== null && risk.predicted_delay_min > 0) {
    parts.push(`Predicted inbound delay penalty is +${risk.predicted_delay_min} min.`);
  }
  if (risk.transfer_requirement_min !== null) {
    parts.push(
      isOps
        ? `Backend-calculated platform transfer requirement is ${risk.transfer_requirement_min} min.`
        : `Estimated platform transfer requirement is ${risk.transfer_requirement_min} min.`,
    );
  }

  return parts.join(" ");
}

function mapTripToBoardRows(trip: TripRecord, risk: RiskAssessment): DepartureRow[] {
  const inboundStatus: DepartureRow["status"] =
    risk.status === "CRITICAL"
      ? "DELAYED"
      : risk.predicted_delay_min !== null && risk.predicted_delay_min > 0
        ? "DELAYED"
        : "ON TIME";

  const connectingStatus: DepartureRow["status"] =
    risk.status === "CRITICAL"
      ? "CANCELLED"
      : risk.status === "AT_RISK"
        ? "BOARDING"
        : "ON TIME";

  return [
    {
      time: risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "--:--",
      train: trip.train_1,
      route: `Inbound → ${trip.interchange_station}`,
      destination: `${trip.train_1} · INBOUND TO ${trip.interchange_station}`,
      gate: risk.train_1_platform ?? trip.platform_1 ?? "PF TBD",
      speed: risk.fog_velocity_kmh,
      status: inboundStatus,
    },
    {
      time: risk.train_2_departure_time ?? trip.scheduled_departure ?? "--:--",
      train: trip.train_2,
      route: `${trip.interchange_station} → Onward`,
      destination: `${trip.train_2} · ONWARD FROM ${trip.interchange_station}`,
      gate: risk.train_2_platform ?? trip.platform_2 ?? "PF TBD",
      speed: null,
      status: connectingStatus,
    },
  ];
}

export function LiveFogRadarScreen({
  trip,
  risk,
  trips = [],
  savedJourneys = [],
  isLoadingCatalog = false,
  catalogError = null,
  recheckingId = null,
  stations = [],
  isLoading,
  isRefreshing,
  error,
  isStale,
  onRefresh,
  onSelectTrip,
  onRecheckJourney,
  onRemoveJourney,
  onShowHub,
  onGoToSetup,
  fallbackSection,
}: LiveFogRadarScreenProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const sheetDragControls = useDragControls();
  const [sheetHeight, setSheetHeight] = useState<"peek" | "half" | "full">("half");
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [t1Weather, setT1Weather] = useState<HyperLocalWeather | null>(null);
  const [t2Weather, setT2Weather] = useState<HyperLocalWeather | null>(null);
  const [t1WeatherFailed, setT1WeatherFailed] = useState(false);
  const [t2WeatherFailed, setT2WeatherFailed] = useState(false);
  const [t1Locality, setT1Locality] = useState<string | null>(null);
  const [t2Locality, setT2Locality] = useState<string | null>(null);
  const [railSegments, setRailSegments] = useState<RailSegment[]>([]);
  const lastWeatherPosRef = useRef<{
    t1?: [number, number];
    t2?: [number, number];
    key?: string;
  }>({});

  // Real-clock 15-second refresh (no repeating simulation loop)
  useEffect(() => {
    if (!trip) return;
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setNowMs(Date.now());
      }
    }, 15000);
    return () => window.clearInterval(id);
  }, [trip]);

  const hubCoords = useMemo<[number, number]>(() => {
    const code = trip?.interchange_station ?? "";
    const match = stations.find(
      (s) => s.stationCode.toUpperCase() === code.toUpperCase(),
    );
    if (match && typeof match.lat === "number" && typeof match.lon === "number") {
      return [match.lat, match.lon];
    }
    return [22.5937, 78.9629];
  }, [stations, trip?.interchange_station]);

  const activeStationNameForTracker = resolveStationDisplayName(
    trip?.interchange_station ?? "HUB",
    stations.find(
      (s) => s.stationCode.toUpperCase() === (trip?.interchange_station ?? "").toUpperCase(),
    )?.stationName,
  );

  const t1LiveRaw = useMemo(
    () =>
      resolveExactLiveSection({
        trainNo: trip?.train_1 ?? "T1",
        route: risk?.train1Route ?? [],
        fallbackCoords: hubCoords,
        fallbackStationCode: trip?.interchange_station ?? "HUB",
        fallbackStationName: activeStationNameForTracker,
        scheduledTime: risk?.train_1_arrival_time ?? trip?.scheduled_arrival ?? null,
        liveLocation: risk?.telemetry?.trainLocation ?? null,
        delayMins: risk?.predicted_delay_min ?? 0,
        velocityKmh: risk?.fog_velocity_kmh ?? null,
        role: "inbound",
        nowMs,
      }),
    [
      trip?.train_1,
      risk?.train1Route,
      hubCoords,
      trip?.interchange_station,
      activeStationNameForTracker,
      risk?.train_1_arrival_time,
      trip?.scheduled_arrival,
      risk?.telemetry?.trainLocation,
      risk?.predicted_delay_min,
      risk?.fog_velocity_kmh,
      nowMs,
    ],
  );

  const t2LiveRaw = useMemo(
    () =>
      resolveExactLiveSection({
        trainNo: trip?.train_2 ?? "T2",
        route: risk?.train2Route ?? [],
        fallbackCoords: hubCoords,
        fallbackStationCode: trip?.interchange_station ?? "HUB",
        fallbackStationName: activeStationNameForTracker,
        scheduledTime: risk?.train_2_departure_time ?? trip?.scheduled_departure ?? null,
        liveLocation: null,
        delayMins: 0,
        velocityKmh: 72,
        role: "connecting",
        nowMs,
      }),
    [
      trip?.train_2,
      risk?.train2Route,
      hubCoords,
      trip?.interchange_station,
      activeStationNameForTracker,
      risk?.train_2_departure_time,
      trip?.scheduled_departure,
      nowMs,
    ],
  );

  // Snap both T1 and T2 strictly onto real OSM railway track geometry when available
  const t1Live = useMemo(() => {
    const snapped = snapPointToRail(t1LiveRaw.lat, t1LiveRaw.lng, railSegments);
    return snapped.snapped
      ? {
          ...t1LiveRaw,
          lat: snapped.lat,
          lng: snapped.lng,
          headingDeg: snapped.headingDeg ?? t1LiveRaw.headingDeg,
        }
      : t1LiveRaw;
  }, [t1LiveRaw, railSegments]);

  const t2Live = useMemo(() => {
    const snapped = snapPointToRail(t2LiveRaw.lat, t2LiveRaw.lng, railSegments);
    const lat = snapped.snapped ? snapped.lat : t2LiveRaw.lat;
    const lng = snapped.snapped ? snapped.lng : t2LiveRaw.lng;
    if (import.meta.env.DEV) {
      console.debug(
        `[FogLine TrackSnap] T2 raw=[${t2LiveRaw.lat.toFixed(4)}, ${t2LiveRaw.lng.toFixed(4)}] snapped=[${lat.toFixed(4)}, ${lng.toFixed(4)}] (snapped=${snapped.snapped}, segments=${railSegments.length})`,
      );
    }
    const headingDeg = snapped.snapped ? (snapped.headingDeg ?? t2LiveRaw.headingDeg) : t2LiveRaw.headingDeg;
    const dynamicSection =
      t2LiveRaw.crossingSection.endsWith("→ Corridor") || t2LiveRaw.crossingSection.endsWith("→ Outbound")
        ? resolveNearestSectionCode(lat, lng, stations, headingDeg) ??
          (t2Locality ? t2Locality : t2LiveRaw.crossingSection)
        : t2LiveRaw.crossingSection;
    return {
      ...t2LiveRaw,
      lat,
      lng,
      headingDeg,
      crossingSection: dynamicSection,
    };
  }, [t2LiveRaw, railSegments, stations, t2Locality]);

  // Fetch OSM rail geometry around hub + train 0.1-deg tiles for accurate Snap-to-Track
  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    void Promise.all([
      fetchRailSegmentsNear(hubCoords[0], hubCoords[1]),
      fetchRailSegmentsNear(t1LiveRaw.lat, t1LiveRaw.lng),
      fetchRailSegmentsNear(t2LiveRaw.lat, t2LiveRaw.lng),
    ]).then((groups) => {
      if (cancelled) return;
      const merged = groups.flat();
      if (merged.length > 0) setRailSegments(merged);
    });
    return () => {
      cancelled = true;
    };
  }, [
    trip?.train_1,
    trip?.train_2,
    trip?.interchange_station,
    hubCoords[0],
    hubCoords[1],
    Math.round(t1LiveRaw.lat * 10),
    Math.round(t1LiveRaw.lng * 10),
    Math.round(t2LiveRaw.lat * 10),
    Math.round(t2LiveRaw.lng * 10),
  ]);

  // Independent T1 weather & locality fetch (never cancelled by T2 movement)
  const t1GridLat = Math.round(t1Live.lat * 100) / 100;
  const t1GridLng = Math.round(t1Live.lng * 100) / 100;
  useEffect(() => {
    if (!trip || !risk) return;
    const prev = lastWeatherPosRef.current.t1;
    if (prev && haversineKm(prev[0], prev[1], t1Live.lat, t1Live.lng) <= 2 && t1Weather) {
      return;
    }
    let mounted = true;
    setT1WeatherFailed(false);
    void fetchHyperLocalWeather(t1Live.lat, t1Live.lng).then((w) => {
      if (!mounted) return;
      if (w) {
        lastWeatherPosRef.current.t1 = [t1Live.lat, t1Live.lng];
        setT1Weather(w);
        setT1WeatherFailed(false);
      } else {
        setT1WeatherFailed(true);
      }
    });
    void fetchNearestLocality(t1Live.lat, t1Live.lng).then((loc) => {
      if (mounted && loc) setT1Locality(loc);
    });
    return () => {
      mounted = false;
    };
  }, [trip?.train_1, t1GridLat, t1GridLng]);

  // Independent T2 weather & locality fetch
  const t2GridLat = Math.round(t2Live.lat * 100) / 100;
  const t2GridLng = Math.round(t2Live.lng * 100) / 100;
  useEffect(() => {
    if (!trip || !risk) return;
    const prev = lastWeatherPosRef.current.t2;
    if (prev && haversineKm(prev[0], prev[1], t2Live.lat, t2Live.lng) <= 2 && t2Weather) {
      return;
    }
    let mounted = true;
    setT2WeatherFailed(false);
    void fetchHyperLocalWeather(t2Live.lat, t2Live.lng).then((w) => {
      if (!mounted) return;
      if (w) {
        lastWeatherPosRef.current.t2 = [t2Live.lat, t2Live.lng];
        setT2Weather(w);
        setT2WeatherFailed(false);
      } else {
        setT2WeatherFailed(true);
      }
    });
    void fetchNearestLocality(t2Live.lat, t2Live.lng).then((loc) => {
      if (mounted && loc) setT2Locality(loc);
    });
    return () => {
      mounted = false;
    };
  }, [trip?.train_2, t2GridLat, t2GridLng]);

  useEffect(() => {
    const onSheetSnap = (ev: Event) => {
      const detail = (ev as CustomEvent<{ snap?: "peek" | "half" | "full"; recenter?: boolean }>).detail;
      if (detail?.snap) {
        setSheetHeight(detail.snap);
      }
      if (detail?.recenter) {
        setRecenterSignal((n) => n + 1);
      }
    };
    window.addEventListener("fogline:sheet-snap", onSheetSnap);
    return () => window.removeEventListener("fogline:sheet-snap", onSheetSnap);
  }, []);

  if (isLoading && !risk) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading Fog Radar">
        <RailLoader variant="track" label="Syncing live fog radar telemetry..." />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-56 lg:col-span-7" />
          <Skeleton className="h-56 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (!trip) {
    const hubJourneys: SavedJourneyRecord[] =
      savedJourneys.length > 0 ? savedJourneys : trips;
    return (
      <MonitoredJourneysHub
        journeys={hubJourneys}
        activeTripId={null}
        isLoadingCatalog={isLoadingCatalog}
        catalogError={catalogError}
        recheckingId={recheckingId}
        onOpenJourney={(j) => onSelectTrip?.(j)}
        onRecheckJourney={(j) => onRecheckJourney?.(j)}
        onRemoveJourney={(id) => onRemoveJourney?.(id)}
        onNewJourney={onGoToSetup}
      />
    );
  }

  if (!risk && error) {
    return (
      <Card
        role="alert"
        className="mx-auto max-w-2xl border-[var(--kr-critical-border)] bg-[var(--surface)] p-6"
      >
        <div className="flex items-start gap-3">
          <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--kr-critical)]" aria-hidden="true" />
          <div className="flex-1">
            <h1 className="font-[family-name:var(--kr-font-display)] text-lg font-semibold text-[var(--text)]">
              Unable to Load Live Fog Radar Telemetry
            </h1>
            <p className="mt-1 text-sm text-[var(--kr-critical)]">
              {isOps ? error : COMMUTER_OFFLINE_MESSAGE}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onRefresh} variant="primary" size="sm">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isOps ? "Retry Backend Fetch" : "Retry"}</span>
              </Button>
              <Button onClick={onGoToSetup} variant="outline" size="sm">
                Back to Journey
              </Button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  if (!risk) return null;

  const explanation = buildGroundedExplanation(trip, risk, isOps);
  const boardRows = mapTripToBoardRows(trip, risk);

  const effectiveBuffer = risk.remaining_buffer_min;
  const signedBuffer = effectiveBuffer > 0 ? `+${effectiveBuffer}` : String(effectiveBuffer);

  const telemetry = risk.telemetry ?? null;

  const train1Info = formatTrainLabel(trip.train_1, trip.train_1_name);
  const train2Info = formatTrainLabel(trip.train_2, trip.train_2_name);
  const train1Title = train1Info.name;
  const train2Title = train2Info.name;
  const stationTitle = resolveStationDisplayName(
    trip.interchange_station,
    stations.find((s) => s.stationCode === trip.interchange_station)?.stationName,
  );
  const fallbackPrimary = risk.fallbacks?.[0];
  const fallbackName = fallbackPrimary
    ? resolveTrainName(fallbackPrimary.service_number, fallbackPrimary.name)
    : null;
  const nlp = buildNlpConclusion({
    status: risk.status,
    stationName: stationTitle,
    inFogCorridor: Boolean(risk.telemetry?.inFogCorridor),
    velocityKmh: risk.fog_velocity_kmh,
    remainingBufferMins: risk.remaining_buffer_min,
    transferWalkMins: risk.transfer_requirement_min,
    fallbackTrainName: fallbackName,
  });

  const handleSheetDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y < -60 || info.velocity.y < -300) {
      triggerHaptic("light");
      setSheetHeight((prev) => (prev === "peek" ? "half" : "full"));
    } else if (info.offset.y > 60 || info.velocity.y > 300) {
      triggerHaptic("light");
      setSheetHeight((prev) => (prev === "full" ? "half" : "peek"));
    }
  };

  const sheetHeightValue =
    sheetHeight === "peek" ? "44dvh" : sheetHeight === "half" ? "58dvh" : "88dvh";

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  };

  const mapNode = (
    <RealRailMap
      activeStationCode={trip.interchange_station}
      activeStationName={stationTitle}
      status={risk.status}
      inFogCorridor={Boolean(
        risk.telemetry?.inFogCorridor ??
          (risk.predicted_delay_min !== null && risk.predicted_delay_min > 0),
      )}
      trainLabel={train1Title}
      train1No={trip.train_1}
      train1Name={train1Title}
      train2No={trip.train_2}
      train2Name={train2Title}
      t1Live={t1Live}
      t2Live={t2Live}
      t1Weather={t1Weather}
      t2Weather={t2Weather}
      delay1Min={risk.predicted_delay_min}
      delay2Min={0}
      trainLocation={risk.telemetry?.trainLocation ?? null}
      train1Route={risk.train1Route ?? []}
      train2Route={risk.train2Route ?? []}
      stations={stations}
      walkMins={risk.transfer_requirement_min ?? 3}
      platformFrom={risk.train_1_platform ?? trip.platform_1}
      platformTo={risk.train_2_platform ?? trip.platform_2}
      remainingBufferMin={risk.remaining_buffer_min}
      visibilityMeters={t1Weather?.visibilityMeters ?? telemetry?.visibilityMeters ?? null}
      recenterSignal={recenterSignal}
    />
  );

  const companionContent = (
    <div className="flex flex-col gap-4">
      {/* 1. Header & Primary Train Badge */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          {onShowHub ? (
            <button
              type="button"
              onClick={onShowHub}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-[#0E7490] hover:text-slate-900"
            >
              ← All Journeys
            </button>
          ) : (
            <span className="text-xs font-semibold tracking-wider text-[#0E7490] uppercase">
              Connection Outlook
            </span>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={isRefreshing ? "Refreshing live status" : "Refresh live status"}
            className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {isRefreshing ? (
              <RailLoader size="sm" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-[family-name:var(--kr-font-display)] text-lg leading-snug font-bold tracking-tight text-slate-900 sm:text-xl">
              {train1Title}
            </h1>
            {train1Info.number && (
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold",
                  nlp.tone === "safe"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800",
                )}
              >
                {train1Info.number}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Transfer at <span className="font-semibold text-[#0E7490]">{stationTitle}</span> →{" "}
            <span className="font-semibold text-slate-800">{train2Title}</span>
          </p>

          {/* Separate Live Hyper-Local Weather & Visibility Chips for Train 1 & Train 2 (never shared) */}
          {(() => {
            const t1Key = `${(Math.round(t1Live.lat * 100) / 100).toFixed(2)},${(Math.round(t1Live.lng * 100) / 100).toFixed(2)}`;
            const t2Key = `${(Math.round(t2Live.lat * 100) / 100).toFixed(2)},${(Math.round(t2Live.lng * 100) / 100).toFixed(2)}`;
            const t1MatchedWeather = t1Weather?.coordKey === t1Key ? t1Weather : null;
            const t2MatchedWeather = t2Weather?.coordKey === t2Key ? t2Weather : null;

            const t1Label =
              t1Live.crossingSection &&
              !t1Live.crossingSection.startsWith("At ") &&
              !t1Live.crossingSection.endsWith("→ Corridor")
                ? t1Live.crossingSection
                : t1Locality || t1Live.currentStationName;
            const t2Label =
              t2Live.crossingSection &&
              !t2Live.crossingSection.startsWith("At ") &&
              !t2Live.crossingSection.endsWith("→ Corridor")
                ? t2Live.crossingSection
                : t2Locality || t2Live.currentStationName;
            const t1DisplayWeather = t1MatchedWeather ?? (t1Weather ? { ...t1Weather, isStale: true } : null);
            const t2DisplayWeather = t2MatchedWeather ?? (t2Weather ? { ...t2Weather, isStale: true } : null);

            return (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00B4D8]/30 bg-sky-50/90 px-2.5 py-1 text-[11px] font-semibold text-slate-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#00B4D8]" aria-hidden="true" />
                  <span>
                    T1 · {t1Label} •{" "}
                    {t1DisplayWeather
                      ? `${formatVisibilityLabel(t1DisplayWeather.visibilityMeters)} ${t1DisplayWeather.conditionLabel}`
                      : t1WeatherFailed
                        ? "Weather unavailable"
                        : "Fetching weather…"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0284C7]" aria-hidden="true" />
                  <span>
                    T2 · {t2Label} •{" "}
                    {t2DisplayWeather
                      ? `${formatVisibilityLabel(t2DisplayWeather.visibilityMeters)} ${t2DisplayWeather.conditionLabel}`
                      : t2WeatherFailed
                        ? "Weather unavailable"
                        : "Fetching weather…"}
                  </span>
                </span>
              </div>
            );
          })()}
        </div>
      </div>

      {isStale || error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <span>{isOps ? (error ?? "Showing last valid backend snapshot.") : COMMUTER_OFFLINE_MESSAGE}</span>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={isRefreshing}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* 2. Compact Hero Transfer Visual + 3-Question Conclusion Card */}
      <Suspense
        fallback={
          <div className="flex h-[200px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-sky-50 text-xs font-medium text-slate-600">
            Loading 3D Junction view…
          </div>
        }
      >
        <JunctionStationStory
          train1={trip.train_1}
          train2={trip.train_2}
          station={trip.interchange_station}
          status={risk.status}
          fogVelocityKmh={risk.fog_velocity_kmh}
          transferMinutes={risk.transfer_requirement_min}
          fallbackTrainNo={risk.fallbacks?.[0]?.service_number ?? null}
        />
      </Suspense>

      {/* 2. Unified Transfer Cockpit Card (Timeline + Fog Slider + Q&A + Standby Recovery) */}
      <div id="checkpoint-timeline" className="lg:min-h-[460px] lg:max-h-[680px]">
        <TransferCheckpointScrubber
          train1Name={train1Title}
          train1No={trip.train_1}
          train2Name={train2Title}
          train2No={trip.train_2}
          stationName={stationTitle}
          stationCode={trip.interchange_station}
          arrivalTime={risk.train_1_arrival_time ?? trip.scheduled_arrival}
          departureTime={risk.train_2_departure_time ?? trip.scheduled_departure}
          platform1={risk.train_1_platform ?? trip.platform_1}
          platform2={risk.train_2_platform ?? trip.platform_2}
          baseStatus={risk.status}
          baseBufferMins={risk.remaining_buffer_min}
          transferWalkMins={risk.transfer_requirement_min ?? 8}
          inFogCorridor={Boolean(risk.telemetry?.inFogCorridor)}
          velocityKmh={risk.fog_velocity_kmh}
          fallbackTrainName={fallbackName}
          updatedLabel={`Updated ${formatTimestamp(risk.last_updated_at)}`}
        >
          <ConnectionQaDeck
            tone={nlp.tone}
            badgeLabel={nlp.badgeLabel}
            updatedLabel={`Updated ${formatTimestamp(risk.last_updated_at)}`}
            verdict={nlp.verdict}
            headline={nlp.headline}
            why={nlp.why}
            action={nlp.action}
            ctaLabel={fallbackPrimary ? "View Backup Departures" : "Check Transfer Timeline"}
            onCtaClick={() =>
              fallbackSection
                ? scrollToSection("backup-options")
                : scrollToSection("checkpoint-timeline")
            }
          />

          {fallbackSection ? <div id="backup-options">{fallbackSection}</div> : null}
        </TransferCheckpointScrubber>
      </div>

      {/* 5. Collapsed Technical Details Accordion */}
      <details className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3">
        <summary className="cursor-pointer select-none text-xs font-semibold text-slate-600 hover:text-slate-900">
          View technical details (exact buffer minutes, visibility, and raw breakdown)
        </summary>
        <div className="mt-4 flex flex-col gap-4 border-t border-slate-100 pt-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">Effective Transfer Margin</div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-telemetry">
                {signedBuffer} min
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">Corridor Visibility</div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-telemetry">
                {typeof telemetry?.visibilityMeters === "number"
                  ? `${Math.round(telemetry.visibilityMeters)} m`
                  : "Not supplied"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="text-[11px] text-slate-500">Corridor Speed</div>
              <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-telemetry">
                {risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Not supplied"}
              </div>
            </div>
          </div>

          <RiskBreakdown risk={risk} />

          <TrainDepartureBoard
            title={`${stationTitle} (${trip.interchange_station}) · ACTIVE LEG BOARD`}
            rows={boardRows}
          />

          <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            {explanation}
          </p>
          <p className="text-[11px] text-slate-500">
            Ranked P50/P90 options — advisory only, never auto-booked.
          </p>
        </div>
      </details>
    </div>
  );

  return (
    <>
      {/* Desktop (>= 1024px): True Full-Viewport Split-Screen (~68% Live Rail Map + Right Companion Panel) */}
      <div className="hidden lg:flex lg:h-[calc(100dvh-72px)] lg:w-full lg:overflow-hidden">
        <div className="relative z-0 h-full min-h-[480px] min-w-0 flex-1">{mapNode}</div>
        <aside
          aria-label="Journey companion panel"
          className="h-full min-w-[400px] max-w-[450px] w-[420px] xl:w-[440px] shrink-0 overflow-y-auto overscroll-contain border-l border-slate-200/80 bg-[#f4f3ef] p-5"
        >
          {companionContent}
        </aside>
      </div>

      {/* Mobile (< 1024px): Fixed Full-Screen Live Map (locked below header) + 3-Snap Draggable Bottom Sheet */}
      <div className="fixed inset-x-0 top-[calc(64px+env(safe-area-inset-top,0px))] bottom-0 z-0 overflow-hidden lg:hidden">
        <div className="absolute inset-0 z-0">{mapNode}</div>

        <motion.section
          aria-label="Draggable journey companion sheet"
          initial={false}
          animate={{ height: sheetHeightValue }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 320, damping: 32 }
          }
          drag="y"
          dragListener={false}
          dragControls={sheetDragControls}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.12}
          onDragEnd={handleSheetDragEnd}
          className="fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-[24px] border-t border-slate-200/90 bg-[#f4f3ef] shadow-[0_-12px_40px_rgba(15,23,42,0.18)]"
        >
          {/* Sheet Drag Handle & 3-Snap Pills (only handle triggers sheet drag) */}
          <div
            onPointerDown={(e) => sheetDragControls.start(e)}
            className="flex shrink-0 touch-none flex-col gap-2 border-b border-slate-200/80 bg-[#f4f3ef] px-4 pt-2.5 pb-2.5 select-none"
          >
            <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-slate-800">
                {train1Title} → {stationTitle}
              </span>
              <div
                role="group"
                aria-label="Sheet snap height"
                onPointerDown={(e) => e.stopPropagation()}
                className="flex shrink-0 items-center gap-1"
              >
                {(
                  [
                    { id: "peek", label: "Peek" },
                    { id: "half", label: "Half" },
                    { id: "full", label: "Full" },
                  ] as const
                ).map((snap) => (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic("light");
                      setSheetHeight(snap.id);
                    }}
                    aria-pressed={sheetHeight === snap.id}
                    className={cn(
                      "min-h-[30px] cursor-pointer rounded-full px-2.5 text-[11px] font-semibold transition-colors",
                      sheetHeight === snap.id
                        ? "bg-slate-900 text-white"
                        : "bg-white text-slate-600 border border-slate-200",
                    )}
                  >
                    {snap.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inner Scrollable Area with pb-32 clearance for floating MeniscusTabBar */}
          <div
            style={{ WebkitOverflowScrolling: "touch" }}
            className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-4 pt-3 pb-32"
          >
            {companionContent}
          </div>
        </motion.section>
      </div>
    </>
  );
}
