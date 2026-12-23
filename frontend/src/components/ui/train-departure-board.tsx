import { useEffect, useState, type HTMLAttributes } from "react";
import { resolveTrainName } from "@/lib/railCopy";
import { cn } from "@/lib/utils";

export interface DepartureRow {
  time: string;
  train?: string;
  trainName?: string;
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

function formatCorridorCondition(row: DepartureRow): string {
  if (row.status === "DELAYED") return "Slowed in fog";
  if (row.status === "CANCELLED") return "Disrupted";
  if (typeof row.speed === "number" && Number.isFinite(row.speed) && row.speed > 0 && row.speed < 40) {
    return "Moving slowly";
  }
  return "Running smoothly";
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

      {/* Mobile (< 640px): Compact stacked card rows */}
      <div className="divide-y divide-[var(--border)]/70 sm:hidden" aria-label={`${title} mobile list`}>
        {rows.map((row, idx) => {
          const trainCode = row.train ?? "—";
          const trainTitle = resolveTrainName(row.train, row.trainName);
          const routeText = row.route ?? row.destination;
          const conditionText = formatCorridorCondition(row);

          return (
            <div
              key={`mobile-${row.time}-${trainCode}-${row.destination}-${row.gate}-${idx}`}
              className="flex flex-col gap-1.5 px-3.5 py-3 text-sm"
            >
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-[var(--text)]">{trainTitle}</div>
                  <div className="truncate text-xs text-[var(--text-muted)]">
                    <span className="font-mono">{trainCode}</span> · {routeText}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry">
                  {row.time}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <div className="flex items-center gap-2">
                  <span>{row.gate}</span>
                  <span aria-hidden="true">·</span>
                  <span>{conditionText}</span>
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide",
                    STATUS_TONE[row.status],
                  )}
                >
                  {row.status}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop / Tablet (>= 640px): Full 6-column table */}
      <div className="hidden w-full overflow-x-auto sm:block">
        <div role="table" aria-label={title} className="min-w-[560px]">
          <div
            role="row"
            className="grid grid-cols-[64px_minmax(150px,1.2fr)_minmax(0,1fr)_64px_116px_102px] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase"
          >
            <span role="columnheader">TIME</span>
            <span role="columnheader">TRAIN</span>
            <span role="columnheader">JUNCTION</span>
            <span role="columnheader">PF</span>
            <span role="columnheader">OUTLOOK</span>
            <span role="columnheader" className="text-right">
              STATUS
            </span>
          </div>

          {rows.map((row, idx) => {
            const trainCode = row.train ?? "—";
            const trainTitle = resolveTrainName(row.train, row.trainName);
            const routeText = row.route ?? row.destination;
            const conditionText = formatCorridorCondition(row);

            return (
              <div
                key={`${row.time}-${trainCode}-${row.destination}-${row.gate}-${idx}`}
                role="row"
                className="grid grid-cols-[64px_minmax(150px,1.2fr)_minmax(0,1fr)_64px_116px_102px] items-center gap-3 border-b border-[var(--border)]/70 px-4 py-3 text-sm transition-colors last:border-0 hover:bg-[var(--surface-subtle)]"
              >
                <span className="font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry" role="cell">
                  {row.time}
                </span>
                <div className="min-w-0" role="cell">
                  <div className="truncate font-semibold text-[var(--text)]">{trainTitle}</div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                    {trainCode}
                  </div>
                </div>
                <span className="truncate font-medium text-[var(--text)]" role="cell">
                  {routeText}
                </span>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-telemetry" role="cell">
                  {row.gate}
                </span>
                <span className="text-xs text-[var(--text-muted)]" role="cell">
                  {conditionText}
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
