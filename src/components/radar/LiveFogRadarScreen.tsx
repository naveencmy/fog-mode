import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CloudFog,
  Database,
  OctagonAlert,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { JourneyTimeline } from "@/components/radar/JourneyTimeline";
import { RiskBreakdown } from "@/components/radar/RiskBreakdown";
import { TrackEngineSchematic } from "@/components/railway/TrackEngineSchematic";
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
import { cn } from "@/lib/utils";
import type { RiskAssessment, RiskStatus, TripRecord } from "@/types/api";

export interface LiveFogRadarScreenProps {
  trip: TripRecord | null;
  risk: RiskAssessment | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  isStale: boolean;
  onRefresh: () => void;
  onGoToSetup: () => void;
  onOpenDemoControl: () => void;
  fallbackSection?: ReactNode;
}

const STATUS_SURFACE: Record<
  RiskStatus,
  {
    border: string;
    heroValueColor: string;
    message: string;
    bannerBg: string;
    sparklineColor: string;
    Icon: typeof ShieldCheck;
  }
> = {
  SAFE: {
    border: "border-[#16A34A]/50",
    heroValueColor: "text-[#86efac]",
    message: "Your current connection buffer is sufficient.",
    bannerBg: "bg-[#16A34A]/12 border-[#16A34A]/35 text-[#bbf7d0]",
    sparklineColor: "#16A34A",
    Icon: ShieldCheck,
  },
  AT_RISK: {
    border: "border-[#D97706]/55",
    heroValueColor: "text-[#fcd34d]",
    message: "Your available connection buffer is decreasing.",
    bannerBg: "bg-[#D97706]/14 border-[#D97706]/40 text-[#fde68a]",
    sparklineColor: "#D97706",
    Icon: AlertTriangle,
  },
  CRITICAL: {
    border: "border-destructive/65",
    heroValueColor: "text-destructive",
    message: "Your connecting journey is unlikely to be feasible under the current conditions.",
    bannerBg: "bg-destructive/15 border-destructive/50 text-[#ffb3b6]",
    sparklineColor: "#ff6369",
    Icon: OctagonAlert,
  },
};

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function buildGroundedExplanation(trip: TripRecord, risk: RiskAssessment): string {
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
    parts.push(`Backend-calculated platform transfer requirement is ${risk.transfer_requirement_min} min.`);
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
    risk.status === "CRITICAL" ? "CANCELLED" : risk.status === "AT_RISK" ? "BOARDING" : "ON TIME";

  return [
    {
      time: risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "--:--",
      destination: `${trip.train_1} · INBOUND TO ${trip.interchange_station}`,
      gate: risk.train_1_platform ?? trip.platform_1 ?? "PF TBD",
      status: inboundStatus,
    },
    {
      time: risk.train_2_departure_time ?? trip.scheduled_departure ?? "--:--",
      destination: `${trip.train_2} · ONWARD FROM ${trip.interchange_station}`,
      gate: risk.train_2_platform ?? trip.platform_2 ?? "PF TBD",
      status: connectingStatus,
    },
  ];
}

export function LiveFogRadarScreen({
  trip,
  risk,
  isLoading,
  isRefreshing,
  error,
  isStale,
  onRefresh,
  onGoToSetup,
  onOpenDemoControl,
  fallbackSection,
}: LiveFogRadarScreenProps) {
  const [checkpointIdx, setCheckpointIdx] = useState(0);

  if (isLoading && !risk) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading Fog Radar">
        <RailLoader variant="track" label="Syncing live fog radar telemetry..." />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-52 lg:col-span-2" />
          <Skeleton className="h-52" />
        </div>
        <Skeleton className="h-44" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <Card className="mx-auto max-w-2xl border-2 border-foreground/60 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[10px] border border-accent/45 bg-secondary text-accent">
          <Radar className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-foreground">
          No Active Journey Monitored
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          Configure a multi-leg railway itinerary in Trip Setup to activate live fog velocity tracking, connection buffer prediction, and fallback guidance.
        </p>
        <div className="mt-6 flex justify-center">
          <Button onClick={onGoToSetup}>
            <span>Configure Journey</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </Card>
    );
  }

  if (!risk && error) {
    return (
      <Card role="alert" className="mx-auto max-w-2xl border-2 border-destructive/65 p-6">
        <div className="flex items-start gap-3">
          <OctagonAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="flex-1">
            <h1 className="font-[family-name:var(--kr-font-display)] text-lg font-semibold text-foreground">
              Unable to Load Live Fog Radar Telemetry
            </h1>
            <p className="mt-1 text-sm text-[#ffb3b6]">{error}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onRefresh} variant="primary" size="sm">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Backend Fetch</span>
              </Button>
              <Button onClick={onGoToSetup} variant="outline" size="sm">
                Back to Trip Setup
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
  const explanation = buildGroundedExplanation(trip, risk);
  const velocityHistory = risk.velocity_history ?? [];
  const hasVelocitySeries = velocityHistory.length >= 2;
  const boardRows = mapTripToBoardRows(trip, risk);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold tracking-[0.18em] text-accent uppercase">
              Live Fog Radar
            </span>
            {risk.is_simulated ? (
              <Badge tone="accent">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Simulated Scenario</span>
              </Badge>
            ) : null}
          </div>
          <h1 className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-[28px] tabular-telemetry">
            Train {trip.train_1} → {trip.interchange_station} → Train {trip.train_2}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <Button variant="secondary" size="sm" onClick={onOpenDemoControl}>
            Simulate Delay
          </Button>
        </div>
      </div>

      {isStale || error ? (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-[12px] border border-[#D97706]/55 bg-[#D97706]/12 px-4 py-3 text-xs text-[#fde68a] sm:flex-row sm:items-center sm:text-[13px]"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706] sm:mt-0" aria-hidden="true" />
            <span>
              <strong>Showing last valid backend snapshot (stale):</strong>{" "}
              {error ?? "Live refresh could not reach the backend."}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={onRefresh} disabled={isRefreshing}>
            Retry
          </Button>
        </div>
      ) : null}

      {risk.status === "CRITICAL" && fallbackSection ? fallbackSection : null}

      {/* Primary Row: Connection Status Card (A) + Risk Visualization (B) */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className={cn("flex flex-col justify-between border-2 lg:col-span-2", style.border)}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-2">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge status={risk.status} size="lg" />
                <MonitoringBadge
                  active={!isStale}
                  stale={isStale}
                  simulated={risk.is_simulated}
                />
              </div>
              <CardTitle className="mt-1">Connection Buffer Telemetry</CardTitle>
            </div>

            <div className="text-left sm:text-right">
              <div className="font-mono text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
                Last Recalculated
              </div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-telemetry">
                {formatTimestamp(risk.last_updated_at)}
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-wrap items-baseline gap-3">
              <span
                className={cn(
                  "font-mono text-[42px] leading-none font-bold tracking-tight tabular-telemetry sm:text-[48px]",
                  style.heroValueColor,
                )}
              >
                {risk.remaining_buffer_min > 0 ? `+${risk.remaining_buffer_min}` : risk.remaining_buffer_min}
              </span>
              <div className="flex flex-col">
                <span className="text-base font-semibold text-foreground">minutes remaining</span>
                <span className="text-xs text-muted-foreground">
                  Net transfer buffer after predicted delay &amp; platform walk
                </span>
              </div>
            </div>

            <div
              role={risk.status === "CRITICAL" ? "alert" : "status"}
              className={cn("flex items-start gap-2.5 rounded-[10px] border px-3.5 py-3 text-sm", style.bannerBg)}
            >
              <StatusIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">{style.message}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader className="pb-1">
            <CardTitle>Risk Visualization</CardTitle>
            <CardDescription>
              {typeof risk.risk_score === "number"
                ? "Backend-supplied risk score"
                : "Status-band indicator (no synthetic score)"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 items-center justify-center py-4">
            <RiskGauge status={risk.status} riskScore={risk.risk_score} />
          </CardContent>
        </Card>
      </div>

      {/* Live Station Departure Board + Track & Engine Schematic */}
      <TrainDepartureBoard
        title={`${trip.interchange_station} INTERCHANGE · ACTIVE LEG BOARD`}
        rows={boardRows}
      />

      <TrackEngineSchematic
        train1={trip.train_1}
        train2={trip.train_2}
        station={trip.interchange_station}
        status={risk.status}
        fogVelocityKmh={risk.fog_velocity_kmh}
        transferMinutes={risk.transfer_requirement_min}
      />

      <JourneyTimeline trip={trip} risk={risk} />

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-[family-name:var(--kr-font-display)] text-base font-semibold text-foreground">
              Transfer Checkpoint Scrubber
            </h2>
            <p className="text-xs text-muted-foreground">
              Step through live leg checkpoints and backend telemetry readings
            </p>
          </div>
          <span className="font-mono text-[11px] font-medium text-muted-foreground">
            Use arrow keys or hover ticks
          </span>
        </div>
        <ChapterScrubber
          items={((): ScrubberItem[] => {
            const base: ScrubberItem[] = [
              {
                id: "inbound",
                time: risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "Leg 1",
                title: `Inbound Train ${trip.train_1}`,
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
                title: "Interchange & Platform Transfer",
                detail:
                  risk.transfer_requirement_min !== null
                    ? `Backend transfer requirement is ${risk.transfer_requirement_min} min (mobility factor ${risk.mobility_factor ?? 1}x).`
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
                title: `Connecting Train ${trip.train_2} Departure`,
                detail: `Net remaining transfer buffer: ${risk.remaining_buffer_min} min (${risk.status.replace("_", " ")}).`,
                badge: `${risk.remaining_buffer_min > 0 ? "+" : ""}${risk.remaining_buffer_min} min`,
                status: risk.status,
              },
            ];
            return base;
          })()}
          activeIndex={Math.min(checkpointIdx, 2)}
          onSelect={setCheckpointIdx}
          ariaLabel="Live journey checkpoint scrubber"
        />
      </Card>

      <RiskBreakdown risk={risk} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CloudFog className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Fog Velocity Telemetry</span>
            </CardTitle>
            <CardDescription>
              Corridor speed &amp; fog-induced delay impact
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <TrainSpeedometer
              velocityKmh={risk.fog_velocity_kmh}
              status={risk.status}
              label="Train 1 fog-zone speedometer"
            />

            <div className="flex items-baseline justify-between gap-2 rounded-[10px] border border-border bg-secondary px-3.5 py-3">
              <div>
                <div className="font-mono text-[10px] font-bold text-muted-foreground uppercase">
                  Recent Train Velocity
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-foreground tabular-telemetry">
                  {risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Not supplied"}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-[10px] font-bold text-muted-foreground uppercase">
                  Fog Delay Impact
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-foreground tabular-telemetry">
                  {risk.predicted_delay_min !== null ? `+${risk.predicted_delay_min} min` : "—"}
                </div>
              </div>
            </div>

            {hasVelocitySeries ? (
              <div className="rounded-[10px] border border-border bg-secondary p-3">
                <div className="mb-2 text-[11px] font-medium text-muted-foreground">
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
              <div className="rounded-[10px] border border-dashed border-border bg-secondary/60 px-3.5 py-3 text-xs text-muted-foreground">
                Historical velocity series was not returned for this update. Showing live telemetry point only.
              </div>
            )}

            <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground tabular-telemetry">
              <span>Last updated</span>
              <span>{formatTimestamp(risk.last_updated_at)}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Prediction Explanation</CardTitle>
            <CardDescription>
              Grounded strictly in backend risk parameters
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="rounded-[10px] border border-border bg-secondary p-4 text-sm leading-relaxed text-foreground">
              {explanation}
            </p>
            <div className="text-xs text-muted-foreground">
              Risk classification (<span className="font-semibold text-foreground">{risk.status.replace("_", " ")}</span>) is determined server-side from live telemetry and passenger mobility adjustments.
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Data Freshness &amp; Source</span>
            </CardTitle>
            <CardDescription>Telemetry provenance and sync status</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5 text-xs">
            <div className="flex items-center justify-between rounded-[10px] border border-border bg-secondary px-3 py-2.5">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Last Updated
              </span>
              <span className="font-mono font-semibold text-foreground tabular-telemetry">
                {formatTimestamp(risk.last_updated_at)}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-[10px] border border-border bg-secondary px-3 py-2.5">
              <span className="text-muted-foreground">Simulation Indicator</span>
              <Badge tone={risk.is_simulated ? "accent" : "neutral"}>
                {risk.is_simulated ? "Simulated" : "Live Feed"}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-[10px] border border-border bg-secondary px-3 py-2.5">
              <span className="text-muted-foreground">Data Source</span>
              <span className="font-medium text-foreground">
                {risk.data_source ?? "Kernelraise Risk API"}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-[10px] border border-border bg-secondary px-3 py-2.5">
              <span className="text-muted-foreground">Monitoring State</span>
              <span className="font-medium text-foreground">
                {isStale
                  ? "Stale (Retry Needed)"
                  : (risk.monitoring_state ?? "Active")}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
