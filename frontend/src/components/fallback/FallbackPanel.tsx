import {
  ArrowRight,
  Bus,
  CheckCircle2,
  Clock,
  Info,
  OctagonAlert,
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
import { cn } from "@/lib/utils";
import type { AvailabilitySource, FallbackOption, RiskAssessment, TripRecord } from "@/types/api";

export interface FallbackPanelProps {
  trip: TripRecord;
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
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
    <Bus className="h-4 w-4 text-accent" aria-hidden="true" />
  ) : (
    <TrainFront className="h-4 w-4 text-accent" aria-hidden="true" />
  );
}

export function FallbackPanel({ trip, risk, fallbacks }: FallbackPanelProps) {
  const [selectedAlternative, setSelectedAlternative] = useState<FallbackOption | null>(null);

  const recommended =
    fallbacks.find((item) => item.is_recommended) ?? (fallbacks.length > 0 ? fallbacks[0] : null);
  const additional = recommended
    ? fallbacks.filter((item) => item.id !== recommended.id)
    : [];

  const fallbackBoardRows: DepartureRow[] = fallbacks.map((item) => ({
    time: item.departure_time,
    destination: `${item.service_type} ${item.service_number}`,
    gate: item.platform ? `PF ${item.platform}` : "TBD",
    status: item.is_recommended ? "BOARDING" : "ON TIME",
  }));

  return (
    <section
      aria-label="Critical connection fallback recommendations"
      className="flex flex-col gap-4 rounded-[12px] border-2 border-destructive/75 bg-card p-5 shadow-[0_18px_44px_-14px_rgba(255,99,105,0.22)]"
    >
      <div
        role="alert"
        className="flex flex-col gap-2 rounded-[10px] border border-destructive/50 bg-destructive/14 p-4"
      >
        <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.16em] text-destructive uppercase">
          <OctagonAlert className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>Critical Connection Failure Risk</span>
        </div>
        <p className="text-sm leading-relaxed text-foreground">
          {risk.explanation ??
            `Train ${trip.train_1} → Train ${trip.train_2} at ${trip.interchange_station} is projected to miss transfer requirements (remaining buffer: ${risk.remaining_buffer_min} min).`}
        </p>
      </div>

      {fallbacks.length === 0 ? (
        <Card className="border-border bg-secondary">
          <CardHeader>
            <CardTitle>No Fallback Alternatives Available</CardTitle>
            <CardDescription>
              The backend did not return any qualifying replacement rail or bus services from {trip.interchange_station}.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Recommended recovery: Contact station helpdesk at {trip.interchange_station} for onward endorsement or re-check live telemetry using Refresh.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <TrainDepartureBoard
            title={`${trip.interchange_station} ALTERNATIVE DEPARTURES`}
            rows={fallbackBoardRows}
          />

          {recommended ? (
            <div className="rounded-[12px] border-2 border-accent bg-secondary p-5 shadow-[0_12px_32px_-12px_rgba(195,74,49,0.35)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">Recommended Alternative</Badge>
                  <AvailabilityBadge
                    source={recommended.availability_source}
                    rawAvailability={recommended.availability}
                  />
                </div>
                <span className="font-mono text-xs font-semibold text-muted-foreground uppercase">
                  {recommended.service_type}
                </span>
              </div>

              <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-accent/45 bg-card">
                    <ServiceIcon serviceType={recommended.service_type} />
                  </span>
                  <div>
                    <div className="font-mono text-lg font-bold text-foreground tabular-telemetry">
                      {recommended.service_type} {recommended.service_number}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground tabular-telemetry">
                      <span className="flex items-center gap-1 text-foreground">
                        <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        Departs {recommended.departure_time}
                      </span>
                      <span>Platform {recommended.platform ?? "TBD"}</span>
                      {recommended.estimated_arrival ? (
                        <span>Est. Arrival {recommended.estimated_arrival}</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setSelectedAlternative(recommended)}
                  className="w-full sm:w-auto"
                >
                  <span>Review Alternative</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          {additional.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {additional.map((option) => (
                <div
                  key={option.id}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-[12px] border border-border bg-secondary p-4",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ServiceIcon serviceType={option.service_type} />
                      <span className="font-mono text-sm font-bold text-foreground tabular-telemetry">
                        {option.service_type} {option.service_number}
                      </span>
                    </div>
                    <AvailabilityBadge
                      source={option.availability_source}
                      rawAvailability={option.availability}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground tabular-telemetry">
                    <span className="font-semibold text-foreground">Dep {option.departure_time}</span>
                    <span>Platform {option.platform ?? "TBD"}</span>
                    {option.estimated_arrival ? (
                      <span>Arr {option.estimated_arrival}</span>
                    ) : null}
                  </div>

                  <div className="flex justify-end pt-1">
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
                  {selectedAlternative.service_number}
                </DialogTitle>
                <DialogDescription>
                  Read-only itinerary inspection for onward travel from {trip.interchange_station}.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 flex flex-col gap-3 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-[10px] border border-border bg-secondary p-3.5 tabular-telemetry">
                  <div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Departure</div>
                    <div className="mt-0.5 font-mono font-bold text-foreground">
                      {selectedAlternative.departure_time}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Platform</div>
                    <div className="mt-0.5 font-mono font-bold text-foreground">
                      {selectedAlternative.platform ?? "TBD"}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Est. Arrival</div>
                    <div className="mt-0.5 font-mono font-bold text-foreground">
                      {selectedAlternative.estimated_arrival ?? "Not supplied"}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] text-muted-foreground uppercase">Inventory</div>
                    <div className="mt-0.5">
                      <AvailabilityBadge
                        source={selectedAlternative.availability_source}
                        rawAvailability={selectedAlternative.availability}
                      />
                    </div>
                  </div>
                </div>

                {selectedAlternative.notes ? (
                  <p className="rounded-[10px] border border-border bg-secondary px-3.5 py-2.5 text-xs text-muted-foreground">
                    {selectedAlternative.notes}
                  </p>
                ) : null}

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Kernelraise provides decision intelligence and does not execute ticket reservations directly. Proceed to your railway carrier or station desk with service{" "}
                  <strong className="text-foreground">{selectedAlternative.service_number}</strong>.
                </p>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
