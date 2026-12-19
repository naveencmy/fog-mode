import { Activity, Clock, Gauge } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RiskAssessment } from "@/types/api";

export interface OpsBottomDockProps {
  risk: RiskAssessment;
  lastLatencyMs?: number | null;
  activeTripsCount?: number;
  className?: string;
}

export function OpsBottomDock({
  risk,
  lastLatencyMs = null,
  activeTripsCount = 1,
  className,
}: OpsBottomDockProps) {
  const velocity = risk.fog_velocity_kmh;
  const hasVelocity = typeof velocity === "number" && Number.isFinite(velocity);
  const variance = hasVelocity ? Math.round(velocity - 35) : null;
  const varianceText =
    variance === null ? "—" : variance >= 0 ? `+${variance} km/h` : `${variance} km/h`;
  const latencyDisplay = typeof lastLatencyMs === "number" ? `${lastLatencyMs} ms` : "—";

  const tripBars = [Math.min(100, activeTripsCount * 20), Math.min(100, activeTripsCount * 25)];
  const latencyBars = [
    typeof lastLatencyMs === "number"
      ? Math.min(100, Math.max(20, Math.round(lastLatencyMs / 2)))
      : 0,
  ];
  const speedRatio = hasVelocity
    ? Math.min(100, Math.max(12, Math.round((velocity / 100) * 100)))
    : 0;

  return (
    <section
      aria-label="Ops AWS Metrics Dock"
      className={cn(
        "grid grid-cols-1 gap-3 md:grid-cols-3",
        className,
      )}
    >
      {/* 1. Active Monitored Trips */}
      <div className="flex items-center justify-between gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            <Activity className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Active Monitored Trips</span>
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-telemetry">
            {activeTripsCount}
          </div>
        </div>
        <div className="flex h-10 items-end gap-1" aria-hidden="true">
          {tripBars.map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className="w-2 rounded-t bg-[var(--accent)]/80"
            />
          ))}
        </div>
      </div>

      {/* 2. API Telemetry Ping Latency (ms) */}
      <div className="flex items-center justify-between gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            <Clock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>API Telemetry Ping Latency</span>
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-telemetry">
            {latencyDisplay}
          </div>
        </div>
        <div className="flex h-10 items-end gap-1" aria-hidden="true">
          {latencyBars.map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className="w-2 rounded-t bg-[var(--action)]/85"
            />
          ))}
        </div>
      </div>

      {/* 3. Velocity Variance vs. 35 km/h Fog Threshold */}
      <div className="flex items-center justify-between gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
            <Gauge className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span className="truncate">Velocity vs 35 km/h Fog</span>
          </div>
          <div
            className={cn(
              "mt-1 font-mono text-xl font-bold tabular-telemetry",
              variance === null
                ? "text-[var(--text-muted)]"
                : variance < 0
                  ? "text-[var(--kr-critical)]"
                  : "text-[var(--kr-safe)]",
            )}
          >
            {varianceText}
          </div>
        </div>
        <div className="flex w-20 flex-col gap-1" aria-hidden="true">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-mist)]">
            <div
              style={{ width: `${speedRatio}%` }}
              className={cn(
                "h-full rounded-full",
                variance === null
                  ? "bg-[var(--border)]"
                  : variance < 0
                    ? "bg-[var(--kr-critical)]"
                    : "bg-[var(--kr-safe)]",
              )}
            />
          </div>
          <div className="flex justify-between font-mono text-[9px] text-[var(--text-muted)] tabular-telemetry">
            <span>0</span>
            <span>35</span>
            <span>100</span>
          </div>
        </div>
      </div>
    </section>
  );
}
