import {
  AlertTriangle,
  CheckCircle2,
  OctagonAlert,
  RefreshCw,
} from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { RealRailMap } from "@/components/RealRailMap";
import { DispatchDetailPanel } from "@/components/radar/DispatchDetailPanel";
import { DispatchTrackingList, type DispatchTripSummary } from "@/components/radar/DispatchTrackingList";
import { MonitoredJourneysHub, type SavedJourneyRecord } from "@/components/radar/MonitoredJourneysHub";
import { RiskBreakdown } from "@/components/radar/RiskBreakdown";
import { TransferCheckpointScrubber } from "@/components/radar/TransferCheckpointScrubber";
import { SuggestionDrawer } from "@/components/recovery/SuggestionDrawer";
const JunctionStationStory = lazy(() =>
  import("@/components/three/JunctionStationStory").then((m) => ({
    default: m.JunctionStationStory,
  })),
);
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RailLoader } from "@/components/ui/rail-loader";
import { Skeleton } from "@/components/ui/skeleton";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { useAppMode } from "@/context/AppModeContext";
import { COMMUTER_OFFLINE_MESSAGE } from "@/api/client";
import { buildNlpConclusion, resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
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
  onOpenAboutTerms,
  fallbackSection,
}: LiveFogRadarScreenProps) {
  const { isOps } = useAppMode();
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

  const explanation = buildGroundedExplanation(trip, risk, isOps);
  const boardRows = mapTripToBoardRows(trip, risk);

  const effectiveBuffer = risk.remaining_buffer_min;
  const signedBuffer = effectiveBuffer > 0 ? `+${effectiveBuffer}` : String(effectiveBuffer);

  const telemetry = risk.telemetry ?? null;

  const train1Title = resolveTrainName(trip.train_1, trip.train_1_name);
  const train2Title = resolveTrainName(trip.train_2, trip.train_2_name);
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
  const NlpIcon =
    nlp.tone === "critical"
      ? OctagonAlert
      : nlp.tone === "at_risk"
        ? AlertTriangle
        : CheckCircle2;

  return (
    <div className="flex flex-col gap-3.5 pb-28 md:gap-4 md:pb-8">
      {/* 1. Compact 1-Thumb Header Strip (Train Names First) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onShowHub ? (
              <button
                type="button"
                onClick={onShowHub}
                className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--action)] hover:text-[var(--text)]"
              >
                ← All Journeys
              </button>
            ) : null}
            <span className="hidden text-xs font-semibold tracking-wider text-[var(--action)] uppercase sm:inline">
              Connection Outlook
            </span>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={isRefreshing ? "Refreshing live status" : "Refresh live status"}
            className="min-h-[40px] min-w-[40px] px-2.5 sm:min-h-0 sm:min-w-0 sm:px-3"
          >
            {isRefreshing ? (
              <RailLoader size="sm" />
            ) : (
              <RefreshCw className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>
        </div>

        <div className="min-w-0">
          <h1 className="font-[family-name:var(--kr-font-display)] text-lg leading-snug font-bold tracking-tight text-[var(--text)] sm:text-2xl">
            <span>{train1Title}</span>{" "}
            <span className="text-[var(--text-muted)]" aria-hidden="true">→</span>{" "}
            <span className="text-[var(--action)]">{stationTitle}</span>{" "}
            <span className="text-[var(--text-muted)]" aria-hidden="true">→</span>{" "}
            <span>{train2Title}</span>
          </h1>
          <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)] tabular-telemetry">
            {trip.train_1} · {trip.interchange_station} · {trip.train_2}
          </p>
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

      {/* 2. Top Passenger Conclusion Card (3 Questions, 1-screen mobile fit) */}
      <div
        className={cn(
          "rounded-[var(--kr-radius-card)] border p-3.5 shadow-[var(--kr-shadow-card)] sm:p-5",
          nlp.tone === "critical"
            ? "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)]/55"
            : nlp.tone === "at_risk"
              ? "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)]/55"
              : "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)]/55",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 sm:pb-3">
          <Badge tone={nlp.tone}>
            <NlpIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{nlp.badgeLabel}</span>
          </Badge>
          <span className="text-xs text-[var(--text-muted)]">
            Updated {formatTimestamp(risk.last_updated_at)}
          </span>
        </div>

        <div className="grid gap-2.5 sm:gap-4 md:grid-cols-3">
          <div className="rounded-[12px] bg-[var(--surface)] p-3 sm:border sm:border-[var(--border)] sm:p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              1. Will I make my connection?
            </div>
            <div className="mt-1 text-base font-bold text-[var(--text)] sm:mt-1.5 sm:text-lg">
              {nlp.verdict}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{nlp.headline}</p>
          </div>

          <div className="rounded-[12px] bg-[var(--surface)] p-3 sm:border sm:border-[var(--border)] sm:p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              2. Why?
            </div>
            <p className="mt-1 text-xs leading-relaxed font-medium text-[var(--text)] sm:mt-1.5 sm:text-sm">
              {nlp.why}
            </p>
          </div>

          <div className="rounded-[12px] bg-[var(--surface)] p-3 sm:border sm:border-[var(--border)] sm:p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              3. What should I do now?
            </div>
            <p className="mt-1 text-xs leading-relaxed font-medium text-[var(--text)] sm:mt-1.5 sm:text-sm">
              {nlp.action}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Transfer Checkpoint Scrubber Centerpiece */}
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
      />

      {/* 4. Desktop 3-Pane Dispatch Map Console + Mobile Map/Bottom-Sheet */}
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

      {/* 5. Interactive 3D Junction & Backup Advisory */}
      <div className="flex flex-col gap-4 pt-2">
        <Suspense
          fallback={
            <div className="flex h-[230px] w-full items-center justify-center rounded-xl border border-[#C8DCE5] bg-[#DCECF8] text-xs font-medium text-[#102F46] sm:h-[340px]">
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
                    title: `${train2Title} · ${trip.train_2} at ${stationTitle}`,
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
              title: `${resolveTrainName(fb.service_number, fb.name)} · ${fb.service_number}`,
              trainNo: fb.service_number,
              p50SlackMins: fb.buffer_after_arrival_mins ?? 15,
              p90SlackMins: (fb.buffer_after_arrival_mins ?? 15) - 6,
              hoursToDeparture: 12,
            })),
          ]}
          onOpenAboutTerms={() => onOpenAboutTerms?.()}
        />

        {fallbackSection ? <div className="pt-1">{fallbackSection}</div> : null}

        {/* 6. Collapsed Technical Details Accordion (for power users & judges) */}
        <details className="rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <summary className="cursor-pointer select-none text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
            View technical details (exact buffer minutes, visibility, and raw breakdown)
          </summary>
          <div className="mt-4 flex flex-col gap-4 border-t border-[var(--border)] pt-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div className="text-[11px] text-[var(--text-muted)]">Effective Transfer Margin</div>
                <div className="mt-0.5 font-mono text-base font-bold text-[var(--text)] tabular-telemetry">
                  {signedBuffer} min
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div className="text-[11px] text-[var(--text-muted)]">Corridor Visibility</div>
                <div className="mt-0.5 font-mono text-base font-bold text-[var(--text)] tabular-telemetry">
                  {typeof telemetry?.visibilityMeters === "number"
                    ? `${Math.round(telemetry.visibilityMeters)} m`
                    : "Not supplied"}
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                <div className="text-[11px] text-[var(--text-muted)]">Corridor Speed</div>
                <div className="mt-0.5 font-mono text-base font-bold text-[var(--text)] tabular-telemetry">
                  {risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Not supplied"}
                </div>
              </div>
            </div>

            <RiskBreakdown risk={risk} />

            <TrainDepartureBoard
              title={`${stationTitle} (${trip.interchange_station}) · ACTIVE LEG BOARD`}
              rows={boardRows}
            />

            <p className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs leading-relaxed text-[var(--text-muted)]">
              {explanation}
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}
