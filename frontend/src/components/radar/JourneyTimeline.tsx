import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudFog,
  Footprints,
  MapPin,
  OctagonAlert,
  TrainFront,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { RiskAssessment, RiskStatus, TripRecord } from "@/types/api";

export interface JourneyTimelineProps {
  trip: TripRecord;
  risk: RiskAssessment;
  className?: string;
}

const FOG_PHASES: Array<{
  id: string;
  label: string;
  status: RiskStatus;
  Icon: typeof CheckCircle2;
}> = [
  { id: "clear", label: "Clear Approach", status: "SAFE", Icon: CheckCircle2 },
  { id: "belt", label: "Fog Belt Entry", status: "AT_RISK", Icon: AlertTriangle },
  { id: "dense", label: "Dense Fog Lock", status: "CRITICAL", Icon: OctagonAlert },
];

const STATUS_CONNECTOR: Record<RiskStatus, string> = {
  SAFE: "bg-[var(--kr-safe)]",
  AT_RISK: "bg-[var(--kr-at-risk)]",
  CRITICAL: "bg-[var(--kr-critical)]",
};

const STATUS_NODE_RING: Record<RiskStatus, string> = {
  SAFE: "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] text-[var(--kr-safe)]",
  AT_RISK: "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] text-[var(--kr-at-risk)]",
  CRITICAL: "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] text-[var(--kr-critical)]",
};

function activePhaseIndex(status: RiskStatus): number {
  if (status === "CRITICAL") return 2;
  if (status === "AT_RISK") return 1;
  return 0;
}

export function JourneyTimeline({ trip, risk, className }: JourneyTimelineProps) {
  const t1Arrival = risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "Scheduled";
  const t2Departure = risk.train_2_departure_time ?? trip.scheduled_departure ?? "Scheduled";
  const t1Platform = risk.train_1_platform ?? trip.platform_1 ?? "PF TBD";
  const t2Platform = risk.train_2_platform ?? trip.platform_2 ?? "PF TBD";
  const transferLabel =
    risk.transfer_requirement_min !== null
      ? `${risk.transfer_requirement_min}m walk`
      : "Transfer calc";

  const currentPhase = activePhaseIndex(risk.status);
  const reasons = (risk.reasons ?? []).filter((item) => item.trim().length > 0);

  const stages = [
    {
      id: "train-1",
      title: `Train ${trip.train_1}`,
      subtitle: trip.train_1_name ?? "Inbound Leg",
      timing:
        risk.predicted_delay_min !== null && risk.predicted_delay_min > 0
          ? `+${risk.predicted_delay_min}m delay`
          : risk.fog_velocity_kmh !== null
            ? `${risk.fog_velocity_kmh} km/h`
            : "On track",
      meta: t1Platform,
      Icon: TrainFront,
      highlight: "default" as const,
    },
    {
      id: "arrival",
      title: `Arrival at ${trip.interchange_station}`,
      subtitle: "Interchange arrival",
      timing: t1Arrival,
      meta: t1Platform,
      Icon: MapPin,
      highlight: "default" as const,
    },
    {
      id: "transfer",
      title: "Platform Transfer",
      subtitle: trip.mobility_level.replace(/_/g, " ").toLowerCase(),
      timing: transferLabel,
      meta:
        risk.remaining_buffer_min >= 0
          ? `+${risk.remaining_buffer_min}m left`
          : `${risk.remaining_buffer_min}m deficit`,
      Icon: Footprints,
      highlight: "status" as const,
    },
    {
      id: "train-2",
      title: `Train ${trip.train_2} Departure`,
      subtitle: trip.train_2_name ?? "Connecting Leg",
      timing: t2Departure,
      meta: t2Platform,
      Icon: TrainFront,
      highlight: "default" as const,
    },
  ];

  return (
    <Card className={cn("flex h-full flex-col justify-between p-4", className)}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 p-0 pb-3">
        <div>
          <CardTitle className="text-base font-semibold text-[var(--text)]">
            Journey &amp; Incident Timeline
          </CardTitle>
          <CardDescription className="text-xs text-[var(--text-muted)]">
            Corridor fog progression and transfer leg sequence across {trip.interchange_station}
          </CardDescription>
        </div>

        {risk.journey_progress ? (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 text-xs font-medium text-[var(--action)]">
            {risk.journey_progress}
          </span>
        ) : null}
      </CardHeader>

      <CardContent className="flex flex-col gap-3.5 p-0">
        {/* Fog Corridor Progression Track: Clear Approach -> Fog Belt Entry -> Dense Fog Lock */}
        <div
          aria-label="Fog corridor progression"
          className="grid grid-cols-3 gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5"
        >
          {FOG_PHASES.map((phase, idx) => {
            const Icon = phase.Icon;
            const isActive = idx === currentPhase;
            const isReached = idx <= currentPhase;
            return (
              <div
                key={phase.id}
                className={cn(
                  "relative flex items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-xs transition-colors",
                  isActive
                    ? STATUS_NODE_RING[phase.status]
                    : isReached
                      ? "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                      : "border-transparent bg-transparent text-[var(--text-muted)] opacity-70",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className={cn("truncate", isActive ? "font-semibold" : "font-medium")}>
                  {phase.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* 4-Stage Leg Sequence */}
        <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Journey stages">
          {stages.map((stage, index) => {
            const Icon = stage.Icon;
            const isStatusNode = stage.highlight === "status";
            return (
              <li key={stage.id} className="relative flex flex-row gap-2.5 sm:flex-col">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border bg-[var(--surface-subtle)]",
                      isStatusNode
                        ? STATUS_NODE_RING[risk.status]
                        : "border-[var(--border)] text-[var(--action)]",
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>

                  {index < stages.length - 1 ? (
                    <div className="hidden flex-1 items-center sm:flex" aria-hidden="true">
                      <span
                        className={cn(
                          "h-px w-full",
                          isStatusNode ? STATUS_CONNECTOR[risk.status] : "bg-[var(--border)]",
                        )}
                      />
                      <ArrowRight className="ml-1 h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                    </div>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                  <div>
                    <div className="truncate text-xs font-semibold text-[var(--text)]">
                      {stage.title}
                    </div>
                    <div className="truncate text-[11px] capitalize text-[var(--text-muted)]">
                      {stage.subtitle}
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border)]/70 pt-1.5">
                    <span className="font-mono text-xs font-bold text-[var(--text)] tabular-telemetry">
                      {stage.timing}
                    </span>
                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                      {stage.meta}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        {/* Plain-English Reasons Soft Pill Chips */}
        {reasons.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5" aria-label="Risk evaluation reasons">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
              <CloudFog className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
              <span>Signals:</span>
            </span>
            {reasons.map((reason, idx) => (
              <span
                key={`${idx}-${reason}`}
                className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 text-xs font-medium text-[var(--text)]"
              >
                {reason}
              </span>
            ))}
          </div>
        ) : risk.explanation ? (
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)]/60 px-3 py-2 text-xs leading-relaxed text-[var(--text)]">
            {risk.explanation}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
