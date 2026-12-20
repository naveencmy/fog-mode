import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CloudFog,
  Code2,
  OctagonAlert,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { RealRailMap } from "@/components/RealRailMap";
import { DispatchDetailPanel } from "@/components/radar/DispatchDetailPanel";
import { DispatchTrackingList, type DispatchTripSummary } from "@/components/radar/DispatchTrackingList";
import { JourneyTimeline } from "@/components/radar/JourneyTimeline";
import { MonitoredJourneysHub, type SavedJourneyRecord } from "@/components/radar/MonitoredJourneysHub";
import { OpsBottomDock } from "@/components/radar/OpsBottomDock";
import { RiskBreakdown } from "@/components/radar/RiskBreakdown";
import { SuggestionDrawer } from "@/components/recovery/SuggestionDrawer";
const JunctionStationStory = lazy(() =>
  import("@/components/three/JunctionStationStory").then((m) => ({
    default: m.JunctionStationStory,
  })),
);
import { TrainSpeedometer } from "@/components/railway/TrainSpeedometer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChapterScrubber, type ScrubberItem } from "@/components/ui/chapter-scrubber";
import { RiskGauge } from "@/components/ui/gauge";
import { RailLoader } from "@/components/ui/rail-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { Sparkline } from "@/components/ui/sparkline";
import { MonitoringBadge, StatusBadge } from "@/components/ui/status-badge";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { useAppMode } from "@/context/AppModeContext";
import { COMMUTER_OFFLINE_MESSAGE } from "@/api/client";
import { cn } from "@/lib/utils";
import type { BackendStationSummary, BackendTripSummary } from "@/api/kernelraise";
import type { RawApiSnapshot, RiskAssessment, RiskStatus, TripRecord } from "@/types/api";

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

const STATUS_SURFACE: Record<
  RiskStatus,
  {
    heroValueColor: string;
    ringStroke: string;
    message: string;
    bannerClass: string;
    sparklineColor: string;
    Icon: typeof ShieldCheck;
  }
> = {
  SAFE: {
    heroValueColor: "text-[var(--kr-safe)]",
    ringStroke: "var(--kr-safe)",
    message: "Your current connection buffer is sufficient.",
    bannerClass:
      "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] text-[var(--text)]",
    sparklineColor: "var(--kr-safe)",
    Icon: ShieldCheck,
  },
  AT_RISK: {
    heroValueColor: "text-[var(--kr-at-risk)]",
    ringStroke: "var(--kr-at-risk)",
    message: "Your available connection buffer is decreasing.",
    bannerClass:
      "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] text-[var(--text)]",
    sparklineColor: "var(--kr-at-risk)",
    Icon: AlertTriangle,
  },
  CRITICAL: {
    heroValueColor: "text-[var(--kr-critical)]",
    ringStroke: "var(--kr-critical)",
    message: "Your connecting journey is unlikely to be feasible under the current conditions.",
    bannerClass:
      "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] text-[var(--text)]",
    sparklineColor: "var(--kr-critical)",
    Icon: OctagonAlert,
  },
};

interface DiffEntry {
  path: string;
  previous: unknown;
  current: unknown;
}

function flattenEntries(value: unknown, prefix = ""): Record<string, unknown> {
  if (value === null || typeof value !== "object") {
    return prefix ? { [prefix]: value } : {};
  }
  if (Array.isArray(value)) {
    return prefix ? { [prefix]: value } : {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      Object.assign(out, flattenEntries(child, nextKey));
    } else {
      out[nextKey] = child;
    }
  }
  return out;
}

function computeSnapshotDiff(
  previous: RawApiSnapshot,
  current: RawApiSnapshot,
): DiffEntry[] {
  const prevFlat = {
    ...flattenEntries(previous.request, "request"),
    ...flattenEntries(previous.response, "response"),
  };
  const currFlat = {
    ...flattenEntries(current.request, "request"),
    ...flattenEntries(current.response, "response"),
  };

  const keys = Array.from(new Set([...Object.keys(prevFlat), ...Object.keys(currFlat)]));
  const changed: DiffEntry[] = [];
  for (const path of keys) {
    const prevVal = prevFlat[path];
    const currVal = currFlat[path];
    if (JSON.stringify(prevVal) !== JSON.stringify(currVal)) {
      changed.push({ path, previous: prevVal, current: currVal });
    }
  }
  return changed;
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

const RIM_RADIUS = 44;
const RIM_CIRCUMFERENCE = 2 * Math.PI * RIM_RADIUS;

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
  lastLatencyMs = null,
  secretsLoaded = null,
  lastRawSnapshot = null,
  previousRawSnapshot = null,
  onRefresh,
  onSelectTrip,
  onRecheckJourney,
  onRemoveJourney,
  onShowHub,
  onGoToSetup,
  onOpenDemoControl,
  onOpenAboutTerms,
  fallbackSection,
}: LiveFogRadarScreenProps) {
  const { isOps } = useAppMode();
  const [checkpointIdx, setCheckpointIdx] = useState(0);
  const [showRawDiff, setShowRawDiff] = useState(false);
  const [selectedDispatchId, setSelectedDispatchId] = useState<string>("");
  const [sheetHeight, setSheetHeight] = useState<"peek" | "half" | "full">("half");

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

  const style = STATUS_SURFACE[risk.status];
  const StatusIcon = style.Icon;
  const explanation = buildGroundedExplanation(trip, risk, isOps);
  const velocityHistory = risk.velocity_history ?? [];
  const hasVelocitySeries = velocityHistory.length >= 2;
  const boardRows = mapTripToBoardRows(trip, risk);

  const rawBuffer = risk.raw_buffer_min;
  const effectiveBuffer = risk.remaining_buffer_min;
  const ringRatio =
    rawBuffer && rawBuffer > 0
      ? Math.min(1, Math.max(0, effectiveBuffer / rawBuffer))
      : effectiveBuffer > 0
        ? Math.min(1, effectiveBuffer / 60)
        : 0;
  const ringOffset = RIM_CIRCUMFERENCE * (1 - ringRatio);
  const signedBuffer = effectiveBuffer > 0 ? `+${effectiveBuffer}` : String(effectiveBuffer);

  const telemetry = risk.telemetry ?? null;
  const effectiveSecretsLoaded =
    typeof telemetry?.secretsLoaded === "boolean"
      ? telemetry.secretsLoaded
      : (secretsLoaded ?? null);
  const secretsAriaLabel =
    effectiveSecretsLoaded === true
      ? "Secrets: AWS SM loaded"
      : effectiveSecretsLoaded === false
        ? "Secrets: AWS SM error"
        : "Secrets: AWS SM standby";
  const secretsDotClass =
    effectiveSecretsLoaded === true
      ? "bg-[var(--kr-safe)]"
      : effectiveSecretsLoaded === false
        ? "bg-[var(--kr-critical)]"
        : "bg-[var(--text-muted)]";
  const secretsStateLabel =
    effectiveSecretsLoaded === true
      ? "Loaded"
      : effectiveSecretsLoaded === false
        ? "Error"
        : "Standby";
  const diffEntries =
    isOps && previousRawSnapshot && lastRawSnapshot
      ? computeSnapshotDiff(previousRawSnapshot, lastRawSnapshot)
      : [];

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Compact Header Strip */}
      <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {onShowHub ? (
              <button
                type="button"
                onClick={onShowHub}
                className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--action)] hover:text-[var(--text)]"
              >
                ← All Journeys
              </button>
            ) : null}
            <span className="text-xs font-semibold tracking-wider text-[var(--action)] uppercase">
              Live Fog Radar
            </span>
            {risk.is_simulated ? (
              <Badge tone="accent">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Simulated Scenario</span>
              </Badge>
            ) : null}
          </div>
          <h1 className="mt-0.5 font-[family-name:var(--kr-font-display)] text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
            Train{" "}
            <span className="font-mono tabular-telemetry">{trip.train_1}</span> →{" "}
            <span className="font-mono text-[var(--action)] tabular-telemetry">
              {trip.interchange_station}
            </span>{" "}
            → Train{" "}
            <span className="font-mono tabular-telemetry">{trip.train_2}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOps && typeof lastLatencyMs === "number" ? (
            <span
              aria-label={`Radar API latency ${lastLatencyMs} milliseconds`}
              className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry"
            >
              {lastLatencyMs} ms
            </span>
          ) : null}

          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={isRefreshing}
          >
            {isRefreshing ? (
              <RailLoader size="sm" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>

          {isOps ? (
            <Button variant="secondary" size="sm" onClick={onOpenDemoControl}>
              Simulate Delay
            </Button>
          ) : null}
        </div>
      </div>

      {isStale || error ? (
        <div
          role="alert"
          className="flex flex-col justify-between gap-2.5 rounded-[var(--kr-radius-card)] border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-4 py-2.5 text-xs text-[var(--text)] sm:flex-row sm:items-center sm:text-[13px]"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kr-at-risk)] sm:mt-0" aria-hidden="true" />
            {isOps ? (
              <span>
                <strong>Showing last valid backend snapshot (stale):</strong>{" "}
                {error ?? "Live refresh could not reach the backend."}
              </span>
            ) : (
              <span>{COMMUTER_OFFLINE_MESSAGE}</span>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={isRefreshing}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* 2. Desktop 3-Pane Dispatch Map Console + Mobile Map/Bottom-Sheet */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-12">
        <div className="lg:col-span-3">
          <DispatchTrackingList
            activeTrip={trip}
            activeRisk={risk}
            trips={trips}
            selectedTripId={selectedDispatchId || trip.trip_id}
            onSelectTrip={(item: DispatchTripSummary) => {
              setSelectedDispatchId(item.id);
              if (item.backendTrip && onSelectTrip) {
                onSelectTrip(item.backendTrip);
              }
            }}
          />
        </div>

        <div className="min-h-[460px] lg:col-span-5">
          <RealRailMap
            activeStationCode={trip.interchange_station}
            stations={stations}
            status={risk.status}
            inFogCorridor={Boolean(
              risk.telemetry?.inFogCorridor ??
                (risk.predicted_delay_min !== null && risk.predicted_delay_min > 0),
            )}
            trainLabel={`${trip.train_1}`}
            trainLocation={risk.telemetry?.trainLocation ?? null}
            train1Route={risk.train1Route ?? []}
            train2Route={risk.train2Route ?? []}
          />
        </div>

        <div className="lg:col-span-4">
          <DispatchDetailPanel
            trip={trip}
            risk={risk}
            fallbacks={risk.fallbacks ?? []}
            fallbackSection={fallbackSection}
          />
        </div>
      </div>

      {/* Mobile Dispatch Map + Expandable Bottom Sheet (< 1024px) */}
      <div className="flex flex-col gap-3 lg:hidden">
        <div className="h-[40vh] min-h-[250px] w-full">
          <RealRailMap
            activeStationCode={trip.interchange_station}
            stations={stations}
            status={risk.status}
            inFogCorridor={Boolean(
              risk.telemetry?.inFogCorridor ??
                (risk.predicted_delay_min !== null && risk.predicted_delay_min > 0),
            )}
            trainLabel={`${trip.train_1}`}
            trainLocation={risk.telemetry?.trainLocation ?? null}
            train1Route={risk.train1Route ?? []}
            train2Route={risk.train2Route ?? []}
          />
        </div>

        <section
          aria-label="Mobile dispatch details sheet"
          className={cn(
            "flex flex-col gap-3 overflow-y-auto rounded-t-[18px] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--kr-shadow-elevated)] transition-[max-height] duration-200",
            sheetHeight === "peek"
              ? "max-h-36"
              : sheetHeight === "half"
                ? "max-h-[420px]"
                : "max-h-[78vh]",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
            <span className="h-1 w-10 rounded-full bg-[var(--border)]" aria-hidden="true" />
            <div role="group" aria-label="Sheet height" className="flex items-center gap-1">
              {(["peek", "half", "full"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSheetHeight(mode)}
                  aria-pressed={sheetHeight === mode}
                  className={cn(
                    "min-h-8 cursor-pointer rounded-full px-2.5 text-[11px] font-semibold capitalize transition-colors",
                    sheetHeight === mode
                      ? "bg-[var(--action)] text-[var(--action-text)]"
                      : "bg-[var(--surface-mist)] text-[var(--text-muted)]",
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <DispatchDetailPanel
            trip={trip}
            risk={risk}
            fallbacks={risk.fallbacks ?? []}
            fallbackSection={fallbackSection}
            className="border-0 p-0"
          />
        </section>
      </div>

      {/* 3. Top Hero Strip (Risk Gauge, Effective Buffer, Breakdown) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Block 1: Risk Gauge & Semantic Status */}
        <Card className="flex flex-col justify-between p-4 lg:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge status={risk.status} size="md" />
            <MonitoringBadge
              active={!isStale}
              stale={isStale}
              simulated={risk.is_simulated}
            />
          </div>

          <div className="flex flex-1 items-center justify-center pt-2">
            <RiskGauge
              status={risk.status}
              riskScore={risk.risk_score}
              qualitativeSubtitle={isOps ? "Backend risk band" : "Connection risk band"}
              className="max-w-[205px]"
            />
          </div>
        </Card>

        {/* Block 2: Effective Buffer Countdown & Shrinking Rim Ring */}
        <Card className="flex flex-col justify-between p-4 lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-[family-name:var(--kr-font-display)] text-sm font-semibold text-[var(--text)] sm:text-base">
                Effective Buffer
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Net transfer margin after walk &amp; fog
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Updated</div>
              <div className="font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry">
                {formatTimestamp(risk.last_updated_at)}
              </div>
            </div>
          </div>

          <div className="my-2 flex items-center gap-4">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
              <svg
                viewBox="0 0 104 104"
                className="h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="52"
                  cy="52"
                  r={RIM_RADIUS}
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="8"
                />
                <circle
                  cx="52"
                  cy="52"
                  r={RIM_RADIUS}
                  fill="none"
                  stroke={effectiveBuffer <= 0 ? "var(--kr-critical)" : style.ringStroke}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={RIM_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span
                  className={cn(
                    "font-mono text-2xl leading-none font-bold tracking-tight tabular-telemetry",
                    effectiveBuffer <= 0 ? "text-[var(--kr-critical)]" : style.heroValueColor,
                  )}
                >
                  {signedBuffer}
                </span>
                <span className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                  min
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div
                role={risk.status === "CRITICAL" ? "alert" : "status"}
                className={cn(
                  "flex items-start gap-2 rounded-[10px] border px-3 py-2 text-xs leading-relaxed",
                  style.bannerClass,
                )}
              >
                <StatusIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-medium">{style.message}</span>
              </div>
            </div>
          </div>
        </Card>

        {/* Block 3: Buffer Breakdown Bar */}
        <RiskBreakdown risk={risk} className="lg:col-span-4" />
      </div>

      {/* 4. Middle Split (Timeline) */}
      <JourneyTimeline trip={trip} risk={risk} />

      {/* 5. Bottom Ops / AWS Dock + Audit Strip (VISIBLE ONLY IN Ops / AWS MODE) */}
      {isOps ? (
        <>
          <OpsBottomDock
            risk={risk}
            lastLatencyMs={lastLatencyMs}
            activeTripsCount={trips.length > 0 ? trips.length : (trip ? 1 : 0)}
          />
          <section
            aria-label="Ops AWS Telemetry Audit Strip"
            className="rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-mist)]/65 px-4 py-2.5"
          >
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Engine:</span>
                <span className="font-semibold text-[var(--text)]">
                  {telemetry?.engineVersion ?? "Deterministic v1"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Weather Source:</span>
                <span className="font-semibold text-[var(--text)]">
                  {telemetry?.weatherSource ?? "Open-Meteo"}
                  {typeof telemetry?.visibilityMeters === "number" ? (
                    <span className="ml-1 font-mono tabular-telemetry">
                      ({telemetry.visibilityMeters}m)
                    </span>
                  ) : null}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Rail Source:</span>
                <span className="font-semibold text-[var(--text)]">
                  {telemetry?.railSource ?? "Stored / Fallback"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Scheduler:</span>
                <span className="font-semibold text-[var(--text)]">
                  {telemetry?.eventBridgeSchedule ?? "EventBridge 5m"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">State Store:</span>
                <span className="font-semibold text-[var(--text)]">
                  {telemetry?.dynamoState ?? "DynamoDB"}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Train Pos:</span>
                <span className="font-mono font-semibold text-[var(--text)] tabular-telemetry">
                  {telemetry?.trainLocation &&
                  typeof telemetry.trainLocation.lat === "number" &&
                  typeof telemetry.trainLocation.lon === "number"
                    ? `${telemetry.trainLocation.lat.toFixed(2)}, ${telemetry.trainLocation.lon.toFixed(2)} · ${telemetry.trainLocation.source}`
                    : `${trip.interchange_station} · station-fallback`}
                </span>
              </div>

              <div className="flex items-center gap-1.5" aria-label={secretsAriaLabel}>
                <span className="text-[var(--text-muted)]">Secrets:</span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)]">
                  <span>AWS SM</span>
                  <span
                    aria-hidden="true"
                    className={cn("inline-block h-2 w-2 rounded-full", secretsDotClass)}
                  />
                  <span className="text-[var(--text-muted)]">{secretsStateLabel}</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[var(--text-muted)]">Last SNS MessageId:</span>
                <span className="font-mono font-semibold text-[var(--text)] tabular-telemetry">
                  {risk.sns_message_id ?? "No alert dispatched"}
                </span>
              </div>
            </div>

            <button
              type="button"
              aria-expanded={showRawDiff}
              onClick={() => setShowRawDiff((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              <Code2 className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
              <span>Inspect Raw JSON Diff</span>
              {showRawDiff ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {showRawDiff ? (
            <div className="mt-3 border-t border-[var(--border)] pt-3 text-xs">
              {!lastRawSnapshot ? (
                <p className="text-[var(--text-muted)]">No API snapshot captured yet.</p>
              ) : previousRawSnapshot === null ? (
                <div className="flex flex-col gap-2">
                  <div className="font-semibold text-[var(--text)]">
                    Initial evaluation payload (baseline snapshot)
                  </div>
                  <pre className="max-h-60 overflow-auto rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                    {JSON.stringify(lastRawSnapshot, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="font-semibold text-[var(--text)]">
                    Changed keys since previous evaluation ({diffEntries.length})
                  </div>
                  {diffEntries.length === 0 ? (
                    <p className="text-[var(--text-muted)]">
                      No changed keys between previous and latest payload.
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-auto rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3">
                      <ul className="flex flex-col gap-1.5 font-mono text-[11px]">
                        {diffEntries.map((entry) => (
                          <li key={entry.path} className="flex flex-wrap items-baseline gap-2">
                            <span className="font-semibold text-[var(--action)]">{entry.path}:</span>
                            <span className="text-[var(--kr-critical)] line-through">
                              {JSON.stringify(entry.previous) ?? "undefined"}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">→</span>
                            <span className="text-[var(--kr-safe)]">
                              {JSON.stringify(entry.current) ?? "undefined"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </section>
        </>
      ) : null}

      {/* 5. Secondary Telemetry Row (Below the fold) */}
      <div className="flex flex-col gap-4 pt-2">
        <TrainDepartureBoard
          title={`${trip.interchange_station} INTERCHANGE · ACTIVE LEG BOARD`}
          rows={boardRows}
        />

        <Suspense
          fallback={
            <div className="flex h-[320px] w-full items-center justify-center rounded-xl border border-[#C8DCE5] bg-[#DCECF8] text-xs font-medium text-[#102F46]">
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

        <SuggestionDrawer
          origin={trip.interchange_station}
          destination={trip.interchange_station}
          visibilityMeters={risk.telemetry?.visibilityMeters ?? null}
          walkMins={risk.transfer_requirement_min ?? 5}
          candidates={[
            ...(risk.status !== "CRITICAL"
              ? [
                  {
                    id: `direct-${trip.train_2}`,
                    kind: "DIRECT_TRANSFER",
                    title: `Direct Transfer to Train ${trip.train_2} at ${trip.interchange_station}`,
                    trainNo: trip.train_2,
                    p50SlackMins: risk.remaining_buffer_min ?? 10,
                    p90SlackMins: (risk.remaining_buffer_min ?? 10) - 6,
                    hoursToDeparture: 12,
                  },
                ]
              : []),
            ...(risk.fallbacks ?? []).map((fb, idx) => ({
              id: `fb-${fb.service_number}-${idx}`,
              kind: "ALTERNATE_TRAIN",
              title: `${fb.service_number} ${fb.name ?? "Express"}`,
              trainNo: fb.service_number,
              p50SlackMins: fb.buffer_after_arrival_mins ?? 15,
              p90SlackMins: (fb.buffer_after_arrival_mins ?? 15) - 6,
              hoursToDeparture: 12,
            })),
          ]}
          onOpenAboutTerms={() => onOpenAboutTerms?.()}
        />

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-4">
            <CardHeader className="p-0 pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CloudFog className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
                <span>Fog Velocity Telemetry</span>
              </CardTitle>
              <CardDescription>Corridor speed &amp; fog-induced delay impact</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-0">
              <TrainSpeedometer
                velocityKmh={risk.fog_velocity_kmh}
                status={risk.status}
                label="Train 1 fog-zone speedometer"
              />

              <div className="flex items-baseline justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    Recent Train Velocity
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold text-[var(--text)] tabular-telemetry">
                    {risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Not supplied"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    Fog Delay Impact
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--text)] tabular-telemetry">
                    {risk.predicted_delay_min !== null ? `+${risk.predicted_delay_min} min` : "—"}
                  </div>
                </div>
              </div>

              {hasVelocitySeries ? (
                <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                  <div className="mb-2 text-[11px] font-medium text-[var(--text-muted)]">
                    Historical Velocity Trend ({velocityHistory.length} samples)
                  </div>
                  <Sparkline
                    data={velocityHistory.map((pt) => pt.velocity_kmh)}
                    labels={velocityHistory.map((pt) => formatTimestamp(pt.timestamp))}
                    label="Train velocity in fog corridor"
                    color={style.sparklineColor}
                    formatValue={(v) => `${v.toFixed(0)} km/h`}
                  />
                </div>
              ) : (
                <div className="rounded-[10px] border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                  Historical velocity series was not returned for this update. Showing live telemetry point only.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="p-4">
            <CardHeader className="p-0 pb-3">
              <CardTitle className="text-base">Prediction Explanation</CardTitle>
              <CardDescription>
                {isOps
                  ? "Grounded strictly in backend risk parameters"
                  : "Based on live corridor conditions and transfer buffer"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-0">
              <p className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-sm leading-relaxed text-[var(--text)]">
                {explanation}
              </p>
              <div className="text-xs text-[var(--text-muted)]">
                Risk classification (
                <span className="font-semibold text-[var(--text)]">
                  {risk.status.replace("_", " ")}
                </span>
                ) is determined server-side from live telemetry and passenger mobility adjustments.
              </div>
            </CardContent>
          </Card>

          <Card className="p-4">
            <CardHeader className="p-0 pb-3">
              <CardTitle className="text-base">Transfer Checkpoint Scrubber</CardTitle>
              <CardDescription>Step through live leg checkpoints and readings</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ChapterScrubber
                items={((): ScrubberItem[] => [
                  {
                    id: "inbound",
                    time: risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "Leg 1",
                    title: "Inbound",
                    detail:
                      risk.fog_velocity_kmh !== null
                        ? `Corridor fog velocity reported at ${risk.fog_velocity_kmh} km/h with ${risk.predicted_delay_min ?? 0} min predicted delay.`
                        : "Monitoring inbound locomotive progression.",
                    badge:
                      risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Inbound",
                    status: risk.status,
                  },
                  {
                    id: "interchange",
                    time: trip.interchange_station,
                    title: "Transfer",
                    detail:
                      risk.transfer_requirement_min !== null
                        ? isOps
                          ? `Backend transfer requirement is ${risk.transfer_requirement_min} min (mobility factor ${risk.mobility_factor ?? 1}x).`
                          : `Platform transfer requirement is ${risk.transfer_requirement_min} min (mobility factor ${risk.mobility_factor ?? 1}x).`
                        : `Transferring at ${trip.interchange_station} (${trip.mobility_level.replace(/_/g, " ")}).`,
                    badge:
                      risk.transfer_requirement_min !== null
                        ? `${risk.transfer_requirement_min}m walk`
                        : "Transfer",
                    status: risk.status,
                  },
                  {
                    id: "connecting",
                    time: risk.train_2_departure_time ?? trip.scheduled_departure ?? "Leg 2",
                    title: "Onward",
                    detail: `Net remaining transfer buffer: ${risk.remaining_buffer_min} min (${risk.status.replace("_", " ")}).`,
                    badge: `${risk.remaining_buffer_min > 0 ? "+" : ""}${risk.remaining_buffer_min} min`,
                    status: risk.status,
                  },
                ])()}
                activeIndex={Math.min(checkpointIdx, 2)}
                onSelect={setCheckpointIdx}
                ariaLabel="Live journey checkpoint scrubber"
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
