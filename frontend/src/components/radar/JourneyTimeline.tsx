import { ArrowRight, Footprints, MapPin, TrainFront } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { RiskAssessment, RiskStatus, TripRecord } from "@/types/api";

export interface JourneyTimelineProps {
  trip: TripRecord;
  risk: RiskAssessment;
}

const STATUS_CONNECTOR: Record<RiskStatus, string> = {
  SAFE: "bg-[#16A34A]/65",
  AT_RISK: "bg-[#D97706]/75",
  CRITICAL: "bg-destructive/80",
};

const STATUS_NODE_RING: Record<RiskStatus, string> = {
  SAFE: "border-[#16A34A]/65 text-[#86efac]",
  AT_RISK: "border-[#D97706]/70 text-[#fcd34d]",
  CRITICAL: "border-destructive/75 text-[#ffb3b6]",
};

export function JourneyTimeline({ trip, risk }: JourneyTimelineProps) {
  const t1Arrival = risk.train_1_arrival_time ?? trip.scheduled_arrival ?? "Scheduled";
  const t2Departure = risk.train_2_departure_time ?? trip.scheduled_departure ?? "Scheduled";
  const t1Platform = risk.train_1_platform ?? trip.platform_1 ?? "Platform TBD";
  const t2Platform = risk.train_2_platform ?? trip.platform_2 ?? "Platform TBD";
  const transferLabel =
    risk.transfer_requirement_min !== null
      ? `${risk.transfer_requirement_min} min required`
      : "Backend transfer calc";

  const stages = [
    {
      id: "train-1",
      title: `Train ${trip.train_1}`,
      subtitle: trip.train_1_name ?? "Inbound Leg",
      timing:
        risk.predicted_delay_min !== null && risk.predicted_delay_min > 0
          ? `+${risk.predicted_delay_min} min predicted delay`
          : "Inbound monitoring",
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
      subtitle: `Mobility: ${trip.mobility_level.replace(/_/g, " ")}`,
      timing: transferLabel,
      meta:
        risk.remaining_buffer_min >= 0
          ? `${risk.remaining_buffer_min} min buffer left`
          : `${risk.remaining_buffer_min} min deficit`,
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
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Journey Transfer Timeline</CardTitle>
          <CardDescription>
            End-to-end connection sequence across {trip.interchange_station}
          </CardDescription>
        </div>

        {risk.journey_progress ? (
          <span className="rounded-full border border-accent/45 bg-accent/15 px-2.5 py-1 font-mono text-xs font-semibold text-foreground">
            {risk.journey_progress}
          </span>
        ) : null}
      </CardHeader>

      <CardContent>
        <ol className="grid gap-4 md:grid-cols-4 md:gap-3" aria-label="Journey stages">
          {stages.map((stage, index) => {
            const Icon = stage.Icon;
            const isStatusNode = stage.highlight === "status";
            return (
              <li key={stage.id} className="relative flex flex-row gap-3 md:flex-col">
                {index < stages.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-10 left-[17px] h-[calc(100%-1.5rem)] w-0.5 md:hidden",
                      isStatusNode ? STATUS_CONNECTOR[risk.status] : "bg-border",
                    )}
                  />
                ) : null}

                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border bg-secondary",
                      isStatusNode
                        ? STATUS_NODE_RING[risk.status]
                        : "border-accent/45 text-accent",
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>

                  {index < stages.length - 1 ? (
                    <div className="hidden flex-1 items-center md:flex" aria-hidden="true">
                      <span
                        className={cn(
                          "h-0.5 w-full rounded-full",
                          isStatusNode ? STATUS_CONNECTOR[risk.status] : "bg-border",
                        )}
                      />
                      <ArrowRight className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </div>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-[10px] border border-border bg-secondary/85 p-3">
                  <div className="text-xs font-semibold text-foreground">{stage.title}</div>
                  <div className="text-[11px] text-muted-foreground">{stage.subtitle}</div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-dashed border-border pt-2">
                    <span className="font-mono text-xs font-bold text-foreground tabular-telemetry">
                      {stage.timing}
                    </span>
                    <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground tabular-telemetry">
                      {stage.meta}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
