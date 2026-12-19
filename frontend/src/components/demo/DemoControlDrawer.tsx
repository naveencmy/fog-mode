import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudFog,
  Code2,
  RotateCcw,
} from "lucide-react";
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
import type { RawApiSnapshot, SimulateDelayPayload, TripRecord } from "@/types/api";

export interface DemoControlDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTrip: TripRecord | null;
  isSimulated: boolean;
  currentSimulatedDelay: number | null;
  lastLatencyMs?: number | null;
  lastRawSnapshot?: RawApiSnapshot | null;
  previousRawSnapshot?: RawApiSnapshot | null;
  onApplySimulation: (payload: SimulateDelayPayload) => Promise<void>;
  onResetScenario: (tripId: string) => Promise<void>;
}

interface StagePreset {
  delay: SimulateDelayPayload["delay_minutes"];
  scenario: SimulateDelayPayload["scenario"];
  label: string;
  speedsText: string;
  timingText: string;
  recentSpeedsKmh: number[];
  estimatedArrival: string;
  scheduledDeparture: string;
  inFogCorridor: boolean;
  currentHourIst: number;
}

const STAGE_PRESETS: StagePreset[] = [
  {
    delay: 0,
    scenario: "NORMAL",
    label: "Stage 1 • Clear (SAFE)",
    speedsText: "62, 58, 55 km/h",
    timingText: "02:10 → 02:46 IST",
    recentSpeedsKmh: [62, 58, 55],
    estimatedArrival: "02:10",
    scheduledDeparture: "02:46",
    inFogCorridor: true,
    currentHourIst: 2,
  },
  {
    delay: 25,
    scenario: "HIGH_RISK",
    label: "Stage 2 • Fog Belt (AT_RISK)",
    speedsText: "40, 32, 27 km/h",
    timingText: "02:14 → 02:46 IST",
    recentSpeedsKmh: [40, 32, 27],
    estimatedArrival: "02:14",
    scheduledDeparture: "02:46",
    inFogCorridor: true,
    currentHourIst: 2,
  },
  {
    delay: 45,
    scenario: "CRITICAL_SCENARIO",
    label: "Stage 3 • Dense Fog (CRITICAL)",
    speedsText: "26, 20, 16 km/h",
    timingText: "02:26 → 02:46 IST",
    recentSpeedsKmh: [26, 20, 16],
    estimatedArrival: "02:26",
    scheduledDeparture: "02:46",
    inFogCorridor: true,
    currentHourIst: 2,
  },
];

interface DiffEntry {
  path: string;
  previous: unknown;
  current: unknown;
}

function flattenEntries(value: unknown, prefix = ""): Record<string, unknown> {
  if (value === null || typeof value !== "object") {
    return prefix ? { [prefix]: value } : {};
  }
  if (Array.isArray(value)) {
    return prefix ? { [prefix]: value } : {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      Object.assign(out, flattenEntries(child, nextKey));
    } else {
      out[nextKey] = child;
    }
  }
  return out;
}

function computeSnapshotDiff(
  previous: RawApiSnapshot,
  current: RawApiSnapshot,
): DiffEntry[] {
  const prevFlat = {
    ...flattenEntries(previous.request, "request"),
    ...flattenEntries(previous.response, "response"),
  };
  const currFlat = {
    ...flattenEntries(current.request, "request"),
    ...flattenEntries(current.response, "response"),
  };

  const keys = Array.from(new Set([...Object.keys(prevFlat), ...Object.keys(currFlat)]));
  const changed: DiffEntry[] = [];
  for (const path of keys) {
    if (JSON.stringify(prevFlat[path]) !== JSON.stringify(currFlat[path])) {
      changed.push({ path, previous: prevFlat[path], current: currFlat[path] });
    }
  }
  return changed;
}

export function DemoControlDrawer({
  open,
  onOpenChange,
  activeTrip,
  isSimulated,
  currentSimulatedDelay,
  lastLatencyMs = null,
  lastRawSnapshot = null,
  previousRawSnapshot = null,
  onApplySimulation,
  onResetScenario,
}: DemoControlDrawerProps) {
  const [selectedScenario, setSelectedScenario] =
    useState<SimulateDelayPayload["scenario"]>("HIGH_RISK");
  const [forceAlert, setForceAlert] = useState(false);
  const [showRawDiff, setShowRawDiff] = useState(false);
  const [pendingAction, setPendingAction] = useState<"apply" | "reset" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null,
  );

  const selectedOption =
    STAGE_PRESETS.find((item) => item.scenario === selectedScenario) ?? STAGE_PRESETS[1];

  const handleApply = async () => {
    if (!activeTrip) return;
    setPendingAction("apply");
    setFeedback(null);
    try {
      await onApplySimulation({
        trip_id: activeTrip.trip_id,
        delay_minutes: selectedOption.delay,
        scenario: selectedOption.scenario,
        recentSpeedsKmh: selectedOption.recentSpeedsKmh,
        estimatedArrival: selectedOption.estimatedArrival,
        scheduledDeparture: selectedOption.scheduledDeparture,
        inFogCorridor: selectedOption.inFogCorridor,
        currentHourIst: selectedOption.currentHourIst,
        forceAlert,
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
      setSelectedScenario("NORMAL");
      setForceAlert(false);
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

  const diffEntries =
    previousRawSnapshot && lastRawSnapshot
      ? computeSnapshotDiff(previousRawSnapshot, lastRawSnapshot)
      : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="border-l border-[var(--border)] bg-[var(--surface-mist)]">
        <SheetHeader>
          <div className="flex items-center gap-2">
            <CloudFog className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            <SheetTitle>Demo Control</SheetTitle>
          </div>
          <SheetDescription>
            Ops / AWS telemetry harness invoking <span className="font-mono text-[11px]">POST /evaluate-trip</span> fog corridor stages.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col justify-between gap-5 overflow-y-auto p-6">
          <div className="flex flex-col gap-4">
            {/* Simulation Status & Live Latency */}
            <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  Simulation Status
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                  {activeTrip ? (
                    isSimulated ? (
                      <span>
                        Active{" "}
                        {currentSimulatedDelay !== null ? (
                          <span className="font-mono tabular-telemetry">
                            (+{currentSimulatedDelay} min)
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      "Live Baseline"
                    )
                  ) : (
                    "No Active Journey"
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {typeof lastLatencyMs === "number" ? (
                  <span
                    aria-label={`Last API latency ${lastLatencyMs} milliseconds`}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry"
                  >
                    {lastLatencyMs} ms
                  </span>
                ) : null}
                <Badge tone={isSimulated ? "accent" : "neutral"}>
                  {isSimulated ? "Simulated" : "Normal"}
                </Badge>
              </div>
            </div>

            {!activeTrip ? (
              <div className="rounded-[10px] border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 text-xs leading-relaxed text-[var(--text-muted)]">
                Start monitoring a trip in <strong className="text-[var(--text)]">Journey</strong> before running a fog corridor simulation.
              </div>
            ) : (
              <>
                <fieldset className="flex flex-col gap-2.5" disabled={pendingAction !== null}>
                  <legend className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                    Fog Corridor Stage Presets
                  </legend>

                  <div role="radiogroup" aria-label="Simulate Fog Delay" className="flex flex-col gap-2">
                    {STAGE_PRESETS.map((option) => {
                      const selected = selectedScenario === option.scenario;
                      return (
                        <button
                          key={option.scenario}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSelectedScenario(option.scenario)}
                          className={cn(
                            "flex cursor-pointer flex-col gap-1 rounded-[10px] border p-3.5 text-left transition-colors",
                            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                            selected
                              ? "border-[var(--action)] bg-[var(--surface)]"
                              : "border-[var(--border)] bg-[var(--surface-subtle)] hover:bg-[var(--surface)]",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text)]">
                              {option.label}
                            </span>
                            <span
                              className={cn(
                                "h-3.5 w-3.5 rounded-full border",
                                selected
                                  ? "border-[var(--action)] bg-[var(--action)]"
                                  : "border-[var(--text-muted)] bg-transparent",
                              )}
                              aria-hidden="true"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                            <span>{option.speedsText}</span>
                            <span>·</span>
                            <span>{option.timingText}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Optional forceAlert Toggle */}
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-2 font-medium text-[var(--text)]">
                    <BellRing className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
                    <span>Force SNS Alert Dispatch (<span className="font-mono">forceAlert</span>)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={forceAlert}
                    disabled={pendingAction !== null}
                    onChange={(e) => setForceAlert(e.target.checked)}
                    className="h-4 w-4 accent-[var(--action)]"
                  />
                </label>
              </>
            )}

            {feedback ? (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={cn(
                  "flex items-start gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs",
                  feedback.type === "success"
                    ? "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] text-[var(--text)]"
                    : "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] text-[var(--kr-critical)]",
                )}
              >
                {feedback.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kr-safe)]" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kr-critical)]" aria-hidden="true" />
                )}
                <span>{feedback.message}</span>
              </div>
            ) : null}

            {/* Raw JSON Diff Viewer */}
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3">
              <button
                type="button"
                aria-expanded={showRawDiff}
                onClick={() => setShowRawDiff((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              >
                <span className="flex items-center gap-1.5">
                  <Code2 className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
                  <span>Raw JSON Diff</span>
                </span>
                {showRawDiff ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                )}
              </button>

              {showRawDiff ? (
                <div className="mt-2.5 border-t border-[var(--border)] pt-2.5 text-xs">
                  {!lastRawSnapshot ? (
                    <p className="text-[var(--text-muted)]">No API snapshot captured yet.</p>
                  ) : previousRawSnapshot === null ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="font-medium text-[var(--text)]">
                        Initial evaluation payload (baseline snapshot)
                      </div>
                      <pre className="max-h-48 overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                        {JSON.stringify(lastRawSnapshot, null, 2)}
                      </pre>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <div className="font-medium text-[var(--text)]">
                        Changed keys ({diffEntries.length})
                      </div>
                      {diffEntries.length === 0 ? (
                        <p className="text-[var(--text-muted)]">
                          No changed keys between previous and latest payload.
                        </p>
                      ) : (
                        <ul className="flex max-h-48 flex-col gap-1.5 overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 font-mono text-[11px]">
                          {diffEntries.map((entry) => (
                            <li key={entry.path} className="break-all">
                              <span className="font-semibold text-[var(--action)]">
                                {entry.path}:
                              </span>{" "}
                              <span className="text-[var(--kr-critical)] line-through">
                                {JSON.stringify(entry.previous) ?? "undefined"}
                              </span>{" "}
                              <span className="text-[var(--text-muted)]">→</span>{" "}
                              <span className="text-[var(--kr-safe)]">
                                {JSON.stringify(entry.current) ?? "undefined"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[var(--border)] pt-4">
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
                  <span>Reset Scenario</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
