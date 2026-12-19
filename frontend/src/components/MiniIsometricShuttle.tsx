import { lazy, Suspense, useState } from "react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

const LazyLocomotiveCanvas = lazy(() => import("@/components/three/LocomotiveCanvas"));

export type ShuttleStage = "track" | "transfer" | "fallback";

export interface MiniIsometricShuttleProps {
  trainNumber?: string;
  interchangeCode?: string;
  status?: RiskStatus;
  activeStage?: ShuttleStage;
  onStageChange?: (stage: ShuttleStage) => void;
  className?: string;
}

const NODES: Array<{ id: ShuttleStage; label: string }> = [
  { id: "track", label: "Track" },
  { id: "transfer", label: "Transfer" },
  { id: "fallback", label: "Fallback" },
];

export function MiniIsometricShuttle({
  trainNumber = "—",
  interchangeCode = "—",
  status = "SAFE",
  activeStage,
  onStageChange,
  className,
}: MiniIsometricShuttleProps) {
  const [internal, setInternal] = useState<ShuttleStage>(activeStage ?? "track");
  const stage = activeStage ?? internal;
  const riskHex =
    status === "CRITICAL" ? "#ef4444" : status === "AT_RISK" ? "#f59e0b" : "#10b981";

  const handleSelect = (next: ShuttleStage) => {
    setInternal(next);
    onStageChange?.(next);
  };

  return (
    <section
      aria-label="Mini Isometric Shuttle Telemetry"
      className={cn(
        "rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)]",
        className,
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-[family-name:var(--kr-font-display)] text-sm font-bold text-[var(--text)]">
          Live Corridor Telemetry
        </h3>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-mist)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)]">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: riskHex }}
            aria-hidden="true"
          />
          {trainNumber} → {interchangeCode}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)]/60">
        <Suspense fallback={<div className="h-32 w-full" aria-hidden="true" />}>
          <LazyLocomotiveCanvas
            progress={stage === "track" ? 0.18 : stage === "transfer" ? 0.5 : 0.82}
            speedKmh={stage === "fallback" ? 28 : stage === "transfer" ? 42 : 64}
            aspect={status === "CRITICAL" ? "danger" : status === "AT_RISK" ? "caution" : "clear"}
            className="h-32 w-full"
            ariaLabel={`3D locomotive at ${stage} stage`}
          />
        </Suspense>
        <div className="pointer-events-none absolute inset-x-3 bottom-2 flex items-center justify-between font-mono text-[10px] font-semibold text-[var(--action)]">
          <span>Track</span>
          <span>{interchangeCode}</span>
          <span>Fallback</span>
        </div>
      </div>

      {/* 3 clean selector buttons */}
      <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Shuttle stage selector">
        {NODES.map((node) => {
          const isSelected = node.id === stage;
          return (
            <button
              key={node.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleSelect(node.id)}
              className={cn(
                "cursor-pointer rounded-full border py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                isSelected
                  ? "border-[var(--accent)] bg-[var(--surface-mist)] text-[var(--action)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              {node.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

