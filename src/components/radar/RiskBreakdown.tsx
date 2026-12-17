import { Clock, CloudFog, Footprints, Gauge, TimerReset } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RiskAssessment } from "@/types/api";

export interface RiskBreakdownProps {
  risk: RiskAssessment;
}

export function RiskBreakdown({ risk }: RiskBreakdownProps) {
  const factors = [
    {
      label: "Raw Connection Buffer",
      value: risk.raw_buffer_min !== null ? `${risk.raw_buffer_min} min` : "Not supplied",
      explanation: "Scheduled gap between Train 1 arrival and Train 2 departure before delays.",
      Icon: Clock,
    },
    {
      label: "Platform Transfer Requirement",
      value:
        risk.transfer_requirement_min !== null
          ? `${risk.transfer_requirement_min} min`
          : "Not supplied",
      explanation: "Backend-estimated station walking and footbridge transfer duration.",
      Icon: Footprints,
    },
    {
      label: "Mobility Factor",
      value: risk.mobility_factor !== null ? `${risk.mobility_factor.toFixed(1)}x` : "Not supplied",
      explanation: "Applied passenger assistance multiplier used in transfer calculation.",
      Icon: Gauge,
    },
    {
      label: "Fog Velocity",
      value: risk.fog_velocity_kmh !== null ? `${risk.fog_velocity_kmh} km/h` : "Not supplied",
      explanation: "Observed Train 1 speed inside fog-affected corridor segments.",
      Icon: CloudFog,
    },
    {
      label: "Predicted Delay Penalty",
      value:
        risk.predicted_delay_min !== null ? `+${risk.predicted_delay_min} min` : "Not supplied",
      explanation: "Expected inbound arrival slippage projected by the prediction model.",
      Icon: TimerReset,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Risk Factor Breakdown</CardTitle>
        <CardDescription>
          Telemetry inputs returned by the Kernelraise risk engine
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {factors.map((factor) => {
          const Icon = factor.Icon;
          return (
            <div
              key={factor.label}
              className="flex flex-col justify-between gap-2 rounded-[10px] border border-border bg-secondary p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  {factor.label}
                </span>
                <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              </div>
              <div className="font-mono text-xl font-bold text-foreground tabular-telemetry">
                {factor.value}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{factor.explanation}</p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
