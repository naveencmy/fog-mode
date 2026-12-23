import {
  ArrowRight,
  Bus,
  CheckCircle2,
  Clock,
  Info,
  OctagonAlert,
  ShieldCheck,
  Sparkles,
  TrainFront,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import { humanizeRiskExplanation, resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
import type { AvailabilitySource, FallbackOption, RiskAssessment, TripRecord } from "@/types/api";

export interface FallbackPanelProps {
  trip: TripRecord;
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
  className?: string;
}

function AvailabilityBadge({
  source,
  rawAvailability,
}: {
  source: AvailabilitySource;
  rawAvailability: string | null;
}) {
  if (source === "LIVE") {
    return (
      <Badge tone="safe">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Live Availability{rawAvailability ? ` · ${rawAvailability}` : ""}</span>
      </Badge>
    );
  }
  if (source === "DEMO_INVENTORY") {
    return (
      <Badge tone="accent">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        <span>Demo Inventory{rawAvailability ? ` · ${rawAvailability}` : ""}</span>
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <Info className="h-3 w-3" aria-hidden="true" />
      <span>{rawAvailability ? `Unknown · ${rawAvailability}` : "Unknown Availability"}</span>
    </Badge>
  );
}

function ServiceIcon({ serviceType }: { serviceType: string }) {
  return serviceType.toUpperCase().includes("BUS") ? (
    <Bus className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
  ) : (
    <TrainFront className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
  );
}

export function FallbackPanel({ trip, risk, fallbacks, className }: FallbackPanelProps) {
  const { isOps } = useAppMode();
  const [selectedAlternative, setSelectedAlternative] = useState<FallbackOption | null>(null);

  if (risk.status !== "CRITICAL") {
    return (
      <section
        aria-label="Fallback recovery standby"
        className={cn(
          "flex h-full flex-col justify-between gap-3 rounded-[var(--kr-radius-card)] border-[1.5px] border-[var(--accent)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)]",
          className,
        )}
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone="accent">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>Recovery Standby</span>
            </Badge>
            <span className="font-mono text-xs font-semibold text-[var(--text-muted)] tabular-telemetry">
              {trip.interchange_station}
            </span>
          </div>

          <div>
            <h2 className="font-[family-name:var(--kr-font-display)] text-base font-semibold text-[var(--text)]">
              Standby Recovery Ready
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
              {risk.status === "SAFE"
                ? `Your onward transfer at ${trip.interchange_station} is tracking comfortably. Backup rail options remain on standby if corridor fog thickens.`
                : `Your transfer window at ${trip.interchange_station} is tightening. FogLine is monitoring onward backup services in case the connection crosses into critical delay.`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)]/60 p-3 text-xs">
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Hub</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
              {trip.interchange_station}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Onward Train</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
              {trip.train_2}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Buffer</div>
            <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
              {risk.remaining_buffer_min > 0
                ? `+${risk.remaining_buffer_min}m`
                : `${risk.remaining_buffer_min}m`}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const recommended =
    fallbacks.find((item) => item.is_recommended) ?? (fallbacks.length > 0 ? fallbacks[0] : null);
  const additional = recommended
    ? fallbacks.filter((item) => item.id !== recommended.id)
    : [];

  const fallbackBoardRows: DepartureRow[] = fallbacks.map((item) => ({
    time: item.departure_time,
    train: item.service_number,
    route: item.name ?? `${item.service_type} ${item.service_number}`,
    destination: `${item.service_type} ${item.service_number}`,
    gate: item.platform ? (item.platform.toUpperCase().startsWith("PF") || item.platform.toUpperCase().startsWith("GATE") ? item.platform : `PF ${item.platform}`) : "TBD",
    speed: typeof item.buffer_after_arrival_mins === "number" ? `+${item.buffer_after_arrival_mins}m` : "—",
    status: item.is_recommended ? "BOARDING" : "ON TIME",
  }));

  return (
    <section
      aria-label="Critical connection fallback recommendations"
      className={cn(
        "flex h-full flex-col gap-3 rounded-[var(--kr-radius-card)] border-[1.5px] border-[var(--accent)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)]",
        className,
      )}
    >
      <div
        role="alert"
        className="flex flex-col gap-1.5 rounded-[10px] border border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] px-3.5 py-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--kr-critical)] uppercase">
          <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Critical Connection Failure Risk</span>
        </div>
        <p className="text-xs leading-relaxed text-[var(--text)]">
          {humanizeRiskExplanation(risk.explanation, {
            train1Name: resolveTrainName(trip.train_1, trip.train_1_name),
            train2Name: resolveTrainName(trip.train_2, trip.train_2_name),
            stationName: resolveStationDisplayName(trip.interchange_station),
            isCritical: risk.status === "CRITICAL",
          })}
        </p>
      </div>

      {fallbacks.length === 0 ? (
        <Card className="border-[var(--border)] bg-[var(--surface-subtle)] p-4 shadow-none">
          <CardHeader className="p-0 pb-2">
            <CardTitle className="text-sm font-semibold text-[var(--text)]">
              No Fallback Alternatives Available
            </CardTitle>
            <CardDescription className="text-xs text-[var(--text-muted)]">
              {isOps
                ? `The backend did not return any qualifying replacement rail or bus services from ${trip.interchange_station}.`
                : `No qualifying replacement rail or bus services are available from ${trip.interchange_station}.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 text-xs leading-relaxed text-[var(--text-muted)]">
            Recommended recovery: Contact station helpdesk at {trip.interchange_station} for onward endorsement or re-check live telemetry using Refresh.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {recommended ? (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)]/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="accent">Recommended Alternative</Badge>
                  <AvailabilityBadge
                    source={recommended.availability_source}
                    rawAvailability={recommended.availability}
                  />
                </div>
                <span className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  {recommended.service_type}
                </span>
              </div>

              <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
                    <ServiceIcon serviceType={recommended.service_type} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-base font-bold text-[var(--text)]">
                        {resolveTrainName(recommended.service_number, recommended.name)}
                      </span>
                      <span className="font-mono text-xs text-[var(--text-muted)] tabular-telemetry">
                        {recommended.service_number}
                      </span>
                      {recommended.name ? (
                        <span className="truncate text-xs font-medium text-[var(--text-muted)]">
                          {recommended.name}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[var(--text-muted)] tabular-telemetry">
                      <span className="flex items-center gap-1 font-semibold text-[var(--text)]">
                        <Clock className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
                        Departs {recommended.departure_time}
                      </span>
                      <span>Platform {recommended.platform ?? "TBD"}</span>
                      {typeof recommended.buffer_after_arrival_mins === "number" ? (
                        <span className="font-semibold text-[var(--kr-safe)]">
                          +{recommended.buffer_after_arrival_mins}m buffer
                        </span>
                      ) : null}
                      {recommended.estimated_arrival ? (
                        <span>Arr {recommended.estimated_arrival}</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setSelectedAlternative(recommended)}
                  className="w-full sm:w-auto"
                >
                  <span>Review Alternative</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          <TrainDepartureBoard
            title={`${trip.interchange_station} ALTERNATIVE DEPARTURES`}
            rows={fallbackBoardRows}
            className="shadow-none"
          />

          {additional.length > 0 ? (
            <div className="grid gap-2">
              {additional.map((option) => (
                <div
                  key={option.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <ServiceIcon serviceType={option.service_type} />
                    <span className="font-mono text-xs font-bold text-[var(--text)] tabular-telemetry">
                      {option.service_type} {option.service_number}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-telemetry">
                      Dep {option.departure_time} · PF {option.platform ?? "TBD"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AvailabilityBadge
                      source={option.availability_source}
                      rawAvailability={option.availability}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedAlternative(option)}
                    >
                      Review Alternative
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      <Dialog
        open={selectedAlternative !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedAlternative(null);
        }}
      >
        <DialogContent>
          {selectedAlternative ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Alternative Service Review — {selectedAlternative.service_type}{" "}
                  <span className="font-mono tabular-telemetry">
                    {selectedAlternative.service_number}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  {selectedAlternative.name
                    ? `${selectedAlternative.name} · `
                    : ""}
                  Read-only itinerary inspection for onward travel from {trip.interchange_station}.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 flex flex-col gap-3 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase">
                      Departure
                    </div>
                    <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                      {selectedAlternative.departure_time}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase">
                      Platform
                    </div>
                    <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                      {selectedAlternative.platform ?? "TBD"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase">
                      {typeof selectedAlternative.buffer_after_arrival_mins === "number"
                        ? "Buffer After Arrival"
                        : "Est. Arrival"}
                    </div>
                    <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-telemetry">
                      {typeof selectedAlternative.buffer_after_arrival_mins === "number"
                        ? `+${selectedAlternative.buffer_after_arrival_mins} min`
                        : (selectedAlternative.estimated_arrival ?? "Not supplied")}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase">
                      Inventory
                    </div>
                    <div className="mt-0.5">
                      <AvailabilityBadge
                        source={selectedAlternative.availability_source}
                        rawAvailability={selectedAlternative.availability}
                      />
                    </div>
                  </div>
                </div>

                {selectedAlternative.notes ? (
                  <p className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
                    {selectedAlternative.notes}
                  </p>
                ) : null}

                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  FOGLINE provides decision intelligence and does not execute ticket reservations directly. Proceed to your railway carrier or station desk with service{" "}
                  <strong className="font-mono text-[var(--text)] tabular-telemetry">
                    {selectedAlternative.service_number}
                  </strong>
                  .
                </p>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
