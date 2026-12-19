import { Search, TrainFront } from "lucide-react";
import { useMemo, useState } from "react";
import type { BackendTripSummary } from "@/api/kernelraise";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { RiskAssessment, RiskStatus, TripRecord } from "@/types/api";

export interface DispatchTripSummary {
  id: string;
  trainNo: string;
  trainName: string;
  fromCode: string;
  toCode: string;
  durationLabel: string;
  eta: string;
  status: RiskStatus;
  isLiveActive?: boolean;
  backendTrip?: BackendTripSummary;
}

export interface DispatchTrackingListProps {
  activeTrip: TripRecord | null;
  activeRisk: RiskAssessment | null;
  trips?: BackendTripSummary[];
  selectedTripId: string;
  onSelectTrip: (trip: DispatchTripSummary) => void;
  className?: string;
}

export function DispatchTrackingList({
  activeTrip,
  activeRisk,
  trips = [],
  selectedTripId,
  onSelectTrip,
  className,
}: DispatchTrackingListProps) {
  const [query, setQuery] = useState("");

  const items = useMemo<DispatchTripSummary[]>(() => {
    const list: DispatchTripSummary[] = [];
    if (activeTrip && activeRisk) {
      list.push({
        id: activeTrip.trip_id,
        trainNo: activeTrip.train_1,
        trainName: activeTrip.train_1_name ?? `Train ${activeTrip.train_1}`,
        fromCode: activeTrip.interchange_station,
        toCode: activeTrip.train_2,
        durationLabel:
          activeRisk.remaining_buffer_min >= 0
            ? `+${activeRisk.remaining_buffer_min}m`
            : `${activeRisk.remaining_buffer_min}m`,
        eta: activeRisk.train_1_arrival_time ?? activeTrip.scheduled_arrival ?? "--:--",
        status: activeRisk.status,
        isLiveActive: true,
      });
    }

    for (const row of trips) {
      if (list.some((item) => item.id === row.tripId)) continue;
      const buf = row.effectiveBufferMins;
      list.push({
        id: row.tripId,
        trainNo: row.train1No,
        trainName: `Train ${row.train1No}`,
        fromCode: row.stationCode,
        toCode: row.train2No,
        durationLabel:
          typeof buf === "number" ? (buf >= 0 ? `+${buf}m` : `${buf}m`) : "Live",
        eta: row.estimatedArrival ?? "--:--",
        status: row.status ?? "SAFE",
        isLiveActive: false,
        backendTrip: row,
      });
    }
    return list;
  }, [activeTrip, activeRisk, trips]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.trainNo.toLowerCase().includes(q) ||
        item.trainName.toLowerCase().includes(q) ||
        item.fromCode.toLowerCase().includes(q) ||
        item.toCode.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [items, query]);

  return (
    <aside
      aria-label="Tracking list"
      className={cn(
        "flex h-full flex-col gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-[family-name:var(--kr-font-display)] text-sm font-semibold text-[var(--text)]">
          Tracking List
        </h2>
        <span className="rounded-full bg-[var(--surface-mist)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--action)] tabular-telemetry">
          {filtered.length}
        </span>
      </div>

      {/* Lightweight framed search input */}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter train or hub..."
          aria-label="Filter tracked trains"
          className="min-h-9 w-full rounded-[9px] border border-[var(--border)] bg-[var(--page)] pr-3 pl-8 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
        />
      </div>

      {/* Horizontal rail-progress cards from live backend data */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {filtered.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[var(--border)] bg-[var(--page)]/50 p-4 text-center text-xs text-[var(--text-muted)]">
            No monitored trips loaded.
          </div>
        ) : (
          filtered.map((item) => {
            const isSelected = item.id === selectedTripId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTrip(item)}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-2 rounded-[10px] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--surface-mist)]/65"
                    : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--surface-mist)] text-[var(--action)]">
                      <TrainFront className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--text)]">
                        {item.trainName.replace(/^Train\s+/i, "")}
                      </div>
                      <span className="inline-block rounded bg-[var(--surface-mist)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)] tabular-telemetry">
                        {item.trainNo}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={item.status} size="sm" className="shrink-0 whitespace-nowrap" />
                </div>

                {/* Horizontal track progress line */}
                <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-telemetry">
                  <span className="font-bold text-[var(--text)]">{item.fromCode}</span>
                  <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
                  <TrainFront className="h-3 w-3 shrink-0 text-[var(--action)]" aria-hidden="true" />
                  <span className="rounded bg-[var(--page)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                    {item.durationLabel}
                  </span>
                  <span
                    className="h-px flex-1 border-t border-dashed border-[var(--text-muted)]/60"
                    aria-hidden="true"
                  />
                  <span className="font-bold text-[var(--text)]">{item.toCode}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>{item.isLiveActive ? "Active Trip" : item.id}</span>
                  <span className="font-mono font-semibold text-[var(--text)] tabular-telemetry">
                    ETA {item.eta}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
