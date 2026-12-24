import {
  ArrowRight,
  Bus,
  CheckCircle2,
  Info,
  ShieldCheck,
  Sparkles,
  TrainFront,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CircularCarousel, type CarouselItem } from "@/components/ui/circular-carousel";
import { SystemMessage } from "@/components/ui/system-message";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
                ? `Your onward transfer at ${resolveStationDisplayName(trip.interchange_station)} is tracking comfortably. Backup rail options remain on standby if corridor fog thickens.`
                : `Your transfer window at ${resolveStationDisplayName(trip.interchange_station)} is tightening. FogLine is monitoring onward backup services in case the connection crosses into critical delay.`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)]/60 p-3 text-xs sm:grid-cols-3">
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Station</div>
            <div className="mt-0.5 font-semibold text-[var(--text)]">
              {resolveStationDisplayName(trip.interchange_station)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Next Train</div>
            <div className="mt-0.5 font-semibold text-[var(--text)]">
              {resolveTrainName(trip.train_2)}
              <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--text-muted)]">
                {trip.train_2}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Time to Transfer</div>
            <div className="mt-0.5 font-semibold text-[var(--text)]">
              {risk.remaining_buffer_min > 0
                ? `About ${risk.remaining_buffer_min} mins`
                : `Short by ${Math.abs(risk.remaining_buffer_min)} mins`}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const recommended =
    fallbacks.find((item) => item.is_recommended) ?? (fallbacks.length > 0 ? fallbacks[0] : null);

  return (
    <section
      aria-label="Critical connection fallback recommendations"
      className={cn(
        "flex h-full flex-col gap-3 rounded-[var(--kr-radius-card)] border-[1.5px] border-[var(--accent)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)]",
        className,
      )}
    >
      <SystemMessage
        variant="error"
        fill
        cta={
          recommended
            ? { label: "View Backup", onClick: () => setSelectedAlternative(recommended) }
            : undefined
        }
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-bold uppercase tracking-wide text-[var(--kr-critical)]">
            High Chance of Missing Connection
          </span>
          <p className="text-xs leading-relaxed text-[var(--text)] sm:text-sm">
            {humanizeRiskExplanation(risk.explanation, {
              train1Name: resolveTrainName(trip.train_1, trip.train_1_name),
              train2Name: resolveTrainName(trip.train_2, trip.train_2_name),
              stationName: resolveStationDisplayName(trip.interchange_station),
              isCritical: risk.status === "CRITICAL",
            })}
          </p>
        </div>
      </SystemMessage>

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
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-white shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 border border-amber-400/30">
                    Recommended Backup
                  </span>
                  <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    ON TIME
                  </span>
                </div>
                <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  {recommended.service_type}
                </span>
              </div>

              <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-cyan-300">
                    <ServiceIcon serviceType={recommended.service_type} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-base font-bold text-white">
                        {resolveTrainName(recommended.service_number, recommended.name)}
                      </span>
                      <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300 tabular-telemetry">
                        {recommended.service_number}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-300 tabular-telemetry">
                      <span className="font-semibold text-white">
                        Departs {recommended.departure_time}
                      </span>
                      <span>PF {recommended.platform ?? "TBD"}</span>
                      {typeof recommended.buffer_after_arrival_mins === "number" ? (
                        <span className="font-semibold text-emerald-300">
                          +{recommended.buffer_after_arrival_mins}m buffer
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setSelectedAlternative(recommended)}
                  className="min-h-[44px] w-full bg-white text-slate-900 hover:bg-slate-100 sm:min-h-[38px] sm:w-auto"
                >
                  <span>Review Alternative</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          <CircularCarousel
            autoPlay={false}
            items={fallbacks.map((opt, idx): CarouselItem => {
              const title = resolveTrainName(opt.service_number, opt.name);
              const platformLabel = opt.platform ? `Platform ${opt.platform}` : "station enquiry";
              return {
                id: `${opt.id}-${opt.service_number}-${idx}`,
                title,
                subtitle: `${opt.service_number} · ${opt.service_type}`,
                description: `Departs ${opt.departure_time} from ${platformLabel} · ${
                  typeof opt.buffer_after_arrival_mins === "number"
                    ? `Comfortable ${opt.buffer_after_arrival_mins}m transfer window`
                    : "Running smoothly"
                }`,
                badge: idx === 0 ? "Best Backup" : "On Time",
                meta: `Departs ${opt.departure_time}`,
                actionLabel: "Review Alternative",
                onSelect: () => setSelectedAlternative(opt),
              };
            })}
          />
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
