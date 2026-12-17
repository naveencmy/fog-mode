import { AlertCircle, CheckCircle2, CloudFog, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RailLoader } from "@/components/ui/rail-loader";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { SimulateDelayPayload, TripRecord } from "@/types/api";

export interface DemoControlDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTrip: TripRecord | null;
  isSimulated: boolean;
  currentSimulatedDelay: number | null;
  onApplySimulation: (payload: SimulateDelayPayload) => Promise<void>;
  onResetScenario: (tripId: string) => Promise<void>;
}

const DELAY_SCENARIOS: Array<{
  delay: SimulateDelayPayload["delay_minutes"];
  scenario: SimulateDelayPayload["scenario"];
  label: string;
  description: string;
}> = [
  {
    delay: 0,
    scenario: "NORMAL",
    label: "NORMAL CONDITIONS",
    description: "0 min injected delay — baseline corridor visibility",
  },
  {
    delay: 10,
    scenario: "MILD_DEGRADATION",
    label: "+10 MIN — MILD DEGRADATION",
    description: "Absolute +10 min fog penalty applied server-side",
  },
  {
    delay: 25,
    scenario: "HIGH_RISK",
    label: "+25 MIN — HIGH RISK",
    description: "Absolute +25 min fog penalty triggering tight buffer evaluation",
  },
  {
    delay: 45,
    scenario: "CRITICAL_SCENARIO",
    label: "+45 MIN — CRITICAL SCENARIO",
    description: "Absolute +45 min fog penalty forcing immediate fallback check",
  },
];

export function DemoControlDrawer({
  open,
  onOpenChange,
  activeTrip,
  isSimulated,
  currentSimulatedDelay,
  onApplySimulation,
  onResetScenario,
}: DemoControlDrawerProps) {
  const [selectedDelay, setSelectedDelay] = useState<SimulateDelayPayload["delay_minutes"]>(25);
  const [pendingAction, setPendingAction] = useState<"apply" | "reset" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null,
  );

  const selectedOption =
    DELAY_SCENARIOS.find((item) => item.delay === selectedDelay) ?? DELAY_SCENARIOS[0];

  const handleApply = async () => {
    if (!activeTrip) return;
    setPendingAction("apply");
    setFeedback(null);
    try {
      await onApplySimulation({
        trip_id: activeTrip.trip_id,
        delay_minutes: selectedOption.delay,
        scenario: selectedOption.scenario,
      });
      setFeedback({
        type: "success",
        message: `Backend recalculated risk for ${selectedOption.label}.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to apply simulation.",
      });
    } finally {
      setPendingAction(null);
    }
  };

  const handleReset = async () => {
    if (!activeTrip) return;
    setPendingAction("reset");
    setFeedback(null);
    try {
      await onResetScenario(activeTrip.trip_id);
      setSelectedDelay(0);
      setFeedback({
        type: "success",
        message: "Original scenario restored via backend.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to reset scenario.",
      });
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <div className="flex items-center gap-2">
            <CloudFog className="h-4 w-4 text-accent" aria-hidden="true" />
            <SheetTitle>Demo Control</SheetTitle>
          </div>
          <SheetDescription>
            Invoke immediate backend fog delay recalculation using absolute delay scenarios (non-cumulative).
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col justify-between gap-6 overflow-y-auto p-6">
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between rounded-[10px] border border-border bg-card px-4 py-3">
              <div>
                <div className="font-mono text-[10px] font-bold text-muted-foreground uppercase">
                  Simulation Status
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-telemetry">
                  {activeTrip
                    ? isSimulated
                      ? `Active (${currentSimulatedDelay !== null ? `+${currentSimulatedDelay} min` : "Simulated"})`
                      : "Live Baseline"
                    : "No Active Trip"}
                </div>
              </div>
              <Badge tone={isSimulated ? "accent" : "neutral"}>
                {isSimulated ? "Simulated" : "Normal"}
              </Badge>
            </div>

            {!activeTrip ? (
              <div className="rounded-[10px] border border-dashed border-border bg-card/70 p-4 text-xs leading-relaxed text-muted-foreground">
                Start monitoring a trip in <strong>Journey</strong> before running a fog delay simulation.
              </div>
            ) : (
              <fieldset className="flex flex-col gap-2.5" disabled={pendingAction !== null}>
                <legend className="font-mono text-xs font-bold tracking-[0.14em] text-muted-foreground uppercase">
                  Simulate Fog Delay
                </legend>

                <div role="radiogroup" aria-label="Simulate Fog Delay" className="flex flex-col gap-2">
                  {DELAY_SCENARIOS.map((option) => {
                    const selected = selectedDelay === option.delay;
                    return (
                      <button
                        key={option.scenario}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSelectedDelay(option.delay)}
                        className={cn(
                          "flex flex-col gap-1 rounded-[10px] border p-3.5 text-left transition-colors",
                          "focus-visible:outline-2 focus-visible:outline-ring",
                          selected
                            ? "border-2 border-accent bg-secondary"
                            : "border-border bg-card hover:border-input",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-foreground tabular-telemetry">
                            {option.label}
                          </span>
                          <span
                            className={cn(
                              "h-3.5 w-3.5 rounded-full border",
                              selected
                                ? "border-accent bg-accent"
                                : "border-input bg-transparent",
                            )}
                            aria-hidden="true"
                          />
                        </div>
                        <span className="text-[11px] text-muted-foreground">{option.description}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {feedback ? (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={cn(
                  "flex items-start gap-2 rounded-[10px] border px-3.5 py-3 text-xs",
                  feedback.type === "success"
                    ? "border-[#16A34A]/45 bg-[#16A34A]/14 text-[#bbf7d0]"
                    : "border-destructive/50 bg-destructive/14 text-[#ffb3b6]",
                )}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                )}
                <span>{feedback.message}</span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-2.5 border-t border-dashed border-border pt-4">
            <Button
              variant="primary"
              size="lg"
              disabled={!activeTrip || pendingAction !== null}
              onClick={() => void handleApply()}
              className="w-full"
            >
              {pendingAction === "apply" ? (
                <>
                  <RailLoader size="sm" />
                  <span>Recalculating on Backend...</span>
                </>
              ) : (
                <span>Apply simulation</span>
              )}
            </Button>

            <Button
              variant="outline"
              size="md"
              disabled={!activeTrip || pendingAction !== null}
              onClick={() => void handleReset()}
              className="w-full"
            >
              {pendingAction === "reset" ? (
                <>
                  <RailLoader size="sm" />
                  <span>Resetting...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset scenario</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
