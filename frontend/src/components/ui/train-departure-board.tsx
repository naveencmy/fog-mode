import { useEffect, useState, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface DepartureRow {
  time: string;
  train?: string;
  route?: string;
  destination: string;
  gate: string;
  speed?: string | number | null;
  status: "ON TIME" | "BOARDING" | "DELAYED" | "CANCELLED";
}

export interface TrainDepartureBoardProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  rows?: DepartureRow[];
}

const STATUS_TONE: Record<DepartureRow["status"], string> = {
  "ON TIME": "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] text-[var(--kr-safe)]",
  BOARDING: "border-[var(--accent)]/45 bg-[var(--surface-mist)] text-[var(--action)]",
  DELAYED: "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] text-[var(--kr-at-risk)]",
  CANCELLED: "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] text-[var(--kr-critical)]",
};

function formatSpeed(speed: DepartureRow["speed"]): string {
  if (typeof speed === "number" && Number.isFinite(speed)) {
    return `${speed} km/h`;
  }
  if (typeof speed === "string" && speed.trim().length > 0) {
    return speed;
  }
  return "—";
}

export function TrainDepartureBoard({
  title = "DEPARTURES",
  rows = [],
  className,
  ...props
}: TrainDepartureBoardProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--kr-shadow-card)]",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-mist)] px-4 py-2.5">
        <span className="text-xs font-semibold tracking-wider text-[var(--text)] uppercase">
          {title}
        </span>
        <span
          className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]"
          aria-live="polite"
        >
          <span
            key={tick}
            className="size-2 rounded-full bg-[var(--accent)] motion-safe:animate-pulse"
            aria-hidden="true"
          />
          <span>LIVE</span>
        </span>
      </div>

      <div className="overflow-x-auto">
        <div role="table" aria-label={title} className="min-w-[540px]">
          <div
            role="row"
            className="grid grid-cols-[64px_78px_minmax(0,1fr)_64px_86px_102px] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
          >
            <span role="columnheader">TIME</span>
            <span role="columnheader">TRAIN</span>
            <span role="columnheader">ROUTE</span>
            <span role="columnheader">PF</span>
            <span role="columnheader">SPEED</span>
            <span role="columnheader" className="text-right">
              STATUS
            </span>
          </div>

          {rows.map((row, idx) => {
            const trainCode = row.train ?? "—";
            const routeText = row.route ?? row.destination;
            const speedText = formatSpeed(row.speed);

            return (
              <div
                key={`${row.time}-${trainCode}-${row.destination}-${row.gate}-${idx}`}
                role="row"
                className="grid grid-cols-[64px_78px_minmax(0,1fr)_64px_86px_102px] items-center gap-3 border-b border-[var(--border)]/70 px-4 py-3 text-sm transition-colors last:border-0 hover:bg-[var(--surface-subtle)]"
              >
                <span className="font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry" role="cell">
                  {row.time}
                </span>
                <span className="truncate font-mono text-xs font-semibold text-[var(--action)] tabular-telemetry" role="cell">
                  {trainCode}
                </span>
                <span className="truncate font-medium text-[var(--text)]" role="cell">
                  {routeText}
                </span>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-telemetry" role="cell">
                  {row.gate}
                </span>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-telemetry" role="cell">
                  {speedText}
                </span>
                <span role="cell" className="flex justify-end">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
                      STATUS_TONE[row.status],
                    )}
                  >
                    {row.status}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default TrainDepartureBoard;
