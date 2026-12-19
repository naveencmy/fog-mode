import { Check, ChevronDown, ChevronUp, Clock, CloudFog, Gauge, TrainFront } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FallbackPanel } from "@/components/fallback/FallbackPanel";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { FallbackOption, RiskAssessment, TripRecord } from "@/types/api";

export interface DispatchDetailPanelProps {
  trip: TripRecord;
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
  fallbackSection?: ReactNode;
  className?: string;
}

export function DispatchDetailPanel({
  trip,
  risk,
  fallbacks,
  fallbackSection,
  className,
}: DispatchDetailPanelProps) {
  const [telemetryOpen, setTelemetryOpen] = useState(true);
  const [routeOpen, setRouteOpen] = useState(true);

  const effectiveBuffer = risk.remaining_buffer_min;
  const signedBuffer = effectiveBuffer > 0 ? `+${effectiveBuffer}m` : `${effectiveBuffer}m`;
  const visibility = risk.telemetry?.visibilityMeters;
  const visibilityLabel =
    typeof visibility === "number"
      ? `${visibility}m`
      : risk.predicted_delay_min !== null && risk.predicted_delay_min > 0
        ? "Fog Penalty Active"
        : "Clear";

  const primaryFallback = fallbacks[0];

  const routeStops = [
    {
      id: "origin",
      name: `Origin Dispatch (${trip.train_1})`,
      time: "Departed",
      state: "passed" as const,
    },
    {
      id: "corridor",
      name: `Inbound Corridor`,
      time: risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "En route",
      state: "current" as const,
    },
    {
      id: "interchange",
      name: `Interchange ${trip.interchange_station}`,
      time: risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "--:--",
      state: "upcoming" as const,
    },
    ...(risk.status === "CRITICAL" && primaryFallback
      ? [
          {
            id: "recovery",
            name: `Recovery: ${primaryFallback.service_number} (${primaryFallback.name ?? "Alt"})`,
            time: `Dep ${primaryFallback.departure_time}`,
            state: "recovery" as const,
          },
        ]
      : [
          {
            id: "onward",
            name: `Onward Train ${trip.train_2}`,
            time: risk.train_2_departure_time ?? trip.scheduled_departure ?? "--:--",
            state: "upcoming" as const,
          },
        ]),
  ];

  return (
    <aside
      aria-label="Active train detail"
      className={cn(
        "flex h-full flex-col gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4",
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-[var(--surface-mist)] text-[var(--action)]">
            <TrainFront className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-[family-name:var(--kr-font-display)] text-sm font-bold text-[var(--text)]">
              {trip.train_1_name ?? `Train ${trip.train_1}`}
            </div>
            <div className="font-mono text-xs font-semibold text-[var(--text-muted)] tabular-telemetry">
              {trip.train_1} → {trip.interchange_station} → {trip.train_2}
            </div>
          </div>
        </div>
        <StatusBadge status={risk.status} size="sm" />
      </div>

      {/* Collapsible Live Telemetry */}
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--page)]/60">
        <button
          type="button"
          onClick={() => setTelemetryOpen((v) => !v)}
          aria-expanded={telemetryOpen}
          className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <span className="flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
            <span>Live Telemetry</span>
          </span>
          {telemetryOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          )}
        </button>

        {telemetryOpen ? (
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] p-3 text-xs">
            <div className="rounded-[8px] bg-[var(--surface)] px-2.5 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Speed</div>
              <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                {risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "—"}
              </div>
            </div>
            <div className="rounded-[8px] bg-[var(--surface)] px-2.5 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Visibility / Fog</div>
              <div className="mt-0.5 flex items-center gap-1 font-mono font-bold text-[var(--text)] tabular-telemetry">
                <CloudFog className="h-3 w-3 shrink-0 text-[var(--action)]" aria-hidden="true" />
                <span className="truncate">{visibilityLabel}</span>
              </div>
            </div>
            <div className="rounded-[8px] bg-[var(--surface)] px-2.5 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Effective Buffer</div>
              <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                {signedBuffer}
              </div>
            </div>
            <div className="rounded-[8px] bg-[var(--surface)] px-2.5 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Mobility Multiplier</div>
              <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                {risk.mobility_factor !== null ? `${risk.mobility_factor.toFixed(1)}x` : "1.0x"}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Collapsible Route Progress */}
      <div className="rounded-[10px] border border-[var(--border)] bg-[var(--page)]/60">
        <button
          type="button"
          onClick={() => setRouteOpen((v) => !v)}
          aria-expanded={routeOpen}
          className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        >
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
            <span>Route Progress</span>
          </span>
          {routeOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          )}
        </button>

        {routeOpen ? (
          <ol className="flex flex-col gap-2.5 border-t border-[var(--border)] p-3">
            {routeStops.map((stop) => (
              <li key={stop.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  {stop.state === "passed" ? (
                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--kr-safe-bg)] text-[var(--kr-safe)]">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "h-2.5 w-2.5 shrink-0 rounded-full",
                        stop.state === "current"
                          ? "bg-[var(--accent)] ring-4 ring-[var(--accent)]/25"
                          : stop.state === "recovery"
                            ? "bg-[var(--action)]"
                            : "border border-[var(--text-muted)] bg-[var(--surface)]",
                      )}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cn(
                      "truncate",
                      stop.state === "passed"
                        ? "text-[var(--text-muted)] line-through"
                        : stop.state === "current" || stop.state === "recovery"
                          ? "font-semibold text-[var(--text)]"
                          : "text-[var(--text-muted)]",
                    )}
                  >
                    {stop.name}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--text-muted)] tabular-telemetry">
                  {stop.time}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {/* Fallback Recovery Card (crisp 1.5px solid var(--accent) border inside FallbackPanel) */}
      <div className="flex-1">
        {fallbackSection ?? (
          <FallbackPanel trip={trip} risk={risk} fallbacks={fallbacks} />
        )}
      </div>
    </aside>
  );
}
