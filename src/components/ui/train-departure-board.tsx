import { useEffect, useState, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface DepartureRow {
  time: string;
  destination: string;
  gate: string;
  status: "ON TIME" | "BOARDING" | "DELAYED" | "CANCELLED";
}

export interface TrainDepartureBoardProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  rows?: DepartureRow[];
}

const STATUS_TONE: Record<DepartureRow["status"], string> = {
  "ON TIME": "text-[#4ade80]",
  BOARDING: "text-[#f3ead3]",
  DELAYED: "text-[#e0573d]",
  CANCELLED: "text-destructive",
};

export function TrainDepartureBoard({
  title = "DEPARTURES",
  rows = [
    {
      time: "18:40",
      destination: "Night Express",
      gate: "G3",
      status: "BOARDING",
    },
    {
      time: "19:05",
      destination: "Coastal Line",
      gate: "G1",
      status: "ON TIME",
    },
    { time: "19:30", destination: "Metro Loop", gate: "G2", status: "DELAYED" },
  ],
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
        "w-full overflow-hidden rounded-lg border-2 border-foreground/75 bg-card text-card-foreground shadow-[0_12px_32px_-12px_rgba(0,0,0,0.75)]",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between border-b-2 border-foreground/75 bg-secondary px-4 py-2.5">
        <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-foreground">
          {title}
        </span>
        <span
          className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground"
          aria-live="polite"
        >
          <span
            key={tick}
            className="size-1.5 rounded-full bg-accent motion-safe:animate-pulse"
            aria-hidden="true"
          />
          LIVE
        </span>
      </div>
      <div role="table" aria-label={title}>
        {rows.map((row) => (
          <div
            key={`${row.time}-${row.destination}-${row.gate}`}
            role="row"
            className="grid grid-cols-[64px_1fr_auto_auto] items-center gap-3 border-b border-dashed border-border px-4 py-2.5 font-mono text-sm last:border-0"
          >
            <span className="font-bold text-foreground tabular-nums" role="cell">
              {row.time}
            </span>
            <span className="truncate text-foreground uppercase" role="cell">
              {row.destination}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums" role="cell">
              {row.gate}
            </span>
            <span
              role="cell"
              className={cn("text-[11px] font-bold tracking-wider", STATUS_TONE[row.status])}
            >
              {row.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default TrainDepartureBoard;
