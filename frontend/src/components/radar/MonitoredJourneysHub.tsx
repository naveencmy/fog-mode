import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Radar,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { BackendTripSummary } from "@/api/kernelraise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";

export type JourneyBucket = "active" | "upcoming" | "alert" | "finished";
export type JourneyFilter = "all" | JourneyBucket;

export interface SavedJourneyRecord extends BackendTripSummary {
  journeyDate?: string;
  updatedAt?: string;
  isStale?: boolean;
  isLocalOnly?: boolean;
}

export interface MonitoredJourneysHubProps {
  journeys: SavedJourneyRecord[];
  activeTripId: string | null;
  isLoadingCatalog?: boolean;
  catalogError?: string | null;
  recheckingId?: string | null;
  onOpenJourney: (journey: SavedJourneyRecord) => void;
  onRecheckJourney: (journey: SavedJourneyRecord) => void;
  onRemoveJourney: (tripId: string) => void;
  onNewJourney: () => void;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function classifyJourney(j: SavedJourneyRecord): JourneyBucket {
  const statusUpper = (j.status ?? "").toUpperCase();
  if (statusUpper === "COMPLETED" || statusUpper === "FINISHED") return "finished";

  const today = todayIso();
  if (j.journeyDate && j.journeyDate < today) {
    return "finished";
  }
  if (statusUpper === "CRITICAL" || (typeof j.effectiveBufferMins === "number" && j.effectiveBufferMins < 0)) {
    return "alert";
  }
  if (j.journeyDate && j.journeyDate > today) {
    return "upcoming";
  }
  return "active";
}

function formatDisplayDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Today";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatCountdown(iso?: string): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const today = todayIso();
  if (iso <= today) return null;
  const start = new Date(`${today}T00:00:00`).getTime();
  const target = new Date(`${iso}T00:00:00`).getTime();
  const days = Math.round((target - start) / 86_400_000);
  if (days === 1) return "Tomorrow";
  return `In ${days}d`;
}

function formatFeedAge(updatedAt?: string): string {
  if (!updatedAt) return "Synced";
  const ts = Date.parse(updatedAt);
  if (!Number.isFinite(ts)) return "Synced";
  const diffMins = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const hrs = Math.round(diffMins / 60);
  return `${hrs}h ago`;
}

const BUCKET_ORDER: Record<JourneyBucket, number> = {
  active: 0,
  upcoming: 1,
  alert: 2,
  finished: 3,
};

export function MonitoredJourneysHub({
  journeys,
  activeTripId,
  isLoadingCatalog = false,
  catalogError = null,
  recheckingId = null,
  onOpenJourney,
  onRecheckJourney,
  onRemoveJourney,
  onNewJourney,
}: MonitoredJourneysHubProps) {
  const [filter, setFilter] = useState<JourneyFilter>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return journeys
      .map((j) => ({
        journey: j,
        bucket: classifyJourney(j),
      }))
      .sort((a, b) => {
        const aPin = a.journey.tripId === activeTripId ? -1 : 0;
        const bPin = b.journey.tripId === activeTripId ? -1 : 0;
        if (aPin !== bPin) return aPin - bPin;
        return BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
      });
  }, [journeys, activeTripId]);

  const counts = useMemo(() => {
    const c = { all: enriched.length, active: 0, upcoming: 0, alert: 0, finished: 0 };
    for (const item of enriched) {
      c[item.bucket] += 1;
    }
    return c;
  }, [enriched]);

  const visible = useMemo(() => {
    if (filter === "all") return enriched;
    return enriched.filter((item) => item.bucket === filter);
  }, [enriched, filter]);

  if (journeys.length === 0 && !isLoadingCatalog) {
    return (
      <Card className="mx-auto w-full max-w-2xl p-6 text-center sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)] text-[var(--action)]">
          <Radar className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-[var(--text)]">
          No Active Journey Monitored
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
          Configure a multi-leg railway itinerary in Journey to activate live fog velocity tracking, connection buffer prediction, and fallback guidance.
        </p>
        <div className="mt-6 flex justify-center">
          <Button variant="primary" onClick={onNewJourney}>
            <span>Configure Journey</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </Card>
    );
  }

  const filterTabs: Array<{ id: JourneyFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "active", label: "Active", count: counts.active },
    { id: "upcoming", label: "Upcoming", count: counts.upcoming },
    { id: "finished", label: "Finished", count: counts.finished },
    { id: "alert", label: "Missed / Alert", count: counts.alert },
  ];

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-28 md:pb-8">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <span className="text-xs font-semibold tracking-wider text-[var(--action)] uppercase">
            Monitored Journeys Hub
          </span>
          <h1 className="mt-0.5 font-[family-name:var(--kr-font-display)] text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
            Your Tracked Rail Transfers
          </h1>
        </div>
        <Button variant="primary" size="sm" onClick={onNewJourney} className="w-full shrink-0 sm:w-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>+ New Journey</span>
        </Button>
      </div>

      {/* Offline / Delayed Banner when cached journeys exist */}
      {catalogError ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-3.5 py-2.5 text-xs text-[var(--text)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--kr-at-risk)]" aria-hidden="true" />
          <span>Offline / delayed — showing saved journeys</span>
        </div>
      ) : null}

      {/* Compact Pill Filters */}
      <div
        role="tablist"
        aria-label="Filter monitored journeys"
        className="flex flex-wrap items-center gap-1.5"
      >
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                active
                  ? "border-[var(--action)] bg-[var(--action)] text-[var(--action-text)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-telemetry",
                  active ? "bg-white/20 text-white" : "bg-[var(--surface-mist)] text-[var(--text)]",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cards Grid */}
      {visible.length === 0 ? (
        <Card className="p-6 text-center text-sm text-[var(--text-muted)]">
          No journeys in this status filter yet.
        </Card>
      ) : (
        <div className="grid min-w-0 w-full gap-3.5 md:grid-cols-2">
          {visible.map(({ journey, bucket }) => {
            const isSelected = journey.tripId === activeTripId;
            const isFinished = bucket === "finished";
            const isAlert = bucket === "alert";
            const isUpcoming = bucket === "upcoming";
            const train1Title = resolveTrainName(journey.train1No);
            const train2Title = resolveTrainName(journey.train2No);
            const stationTitle = resolveStationDisplayName(journey.stationCode);
            const countdown = formatCountdown(journey.journeyDate);
            const buf = journey.effectiveBufferMins;
            const statusUpper = (journey.status ?? "SAFE").toUpperCase();
            const confirmingDelete = confirmDeleteId === journey.tripId;
            const isRechecking = recheckingId === journey.tripId;

            const badgeTone = isFinished
              ? "neutral"
              : isAlert || statusUpper === "CRITICAL"
                ? "critical"
                : statusUpper === "AT_RISK" || journey.isStale
                  ? "at_risk"
                  : isUpcoming
                    ? "accent"
                    : "safe";

            const badgeLabel = isFinished
              ? "COMPLETED"
              : isUpcoming
                ? "UPCOMING"
                : isAlert
                  ? "MISSED / ALERT"
                  : journey.isStale
                    ? "DELAYED FEED"
                    : statusUpper === "AT_RISK"
                      ? "TIGHT"
                      : "ON TRACK";

            const transferSummary =
              typeof buf !== "number"
                ? "Checking connection..."
                : buf < 0
                  ? "Likely missed — backup suggested"
                  : buf <= 12
                    ? "Tight platform transfer"
                    : "Comfortable transfer";

            return (
              <Card
                key={journey.tripId}
                className={cn(
                  "min-w-0 w-full max-w-full overflow-hidden transition-colors",
                  isSelected && "border-[var(--action)] ring-1 ring-[var(--action)]/30",
                  isFinished && "opacity-80 bg-[var(--surface-subtle)]",
                )}
              >
                <CardContent className="flex flex-col gap-3 p-4">
                  {/* Top Row: Train Names + Hub + Date + Badge */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-[var(--text)]">
                        <span className="truncate">{train1Title}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--action)]" aria-hidden="true" />
                        <span className="truncate">{train2Title}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        <span>via {stationTitle}</span>
                        <span className="font-mono text-[11px]">
                          · {journey.train1No} → {journey.train2No} · {journey.stationCode}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                          <span>{formatDisplayDate(journey.journeyDate)}</span>
                        </span>
                        {countdown ? (
                          <span className="rounded bg-[var(--surface-mist)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)]">
                            {countdown}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <Badge tone={badgeTone}>
                      {isFinished ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      <span>{badgeLabel}</span>
                    </Badge>
                  </div>

                  {/* Platforms & Times */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-mist)]/55 px-3 py-2 text-xs">
                    <span className="font-mono font-medium text-[var(--text)] tabular-telemetry">
                      PF {journey.fromPlatform ?? "—"} ({journey.estimatedArrival ?? "--:--"}) → PF{" "}
                      {journey.toPlatform ?? "—"} ({journey.scheduledDeparture ?? "--:--"})
                    </span>
                  </div>

                  {/* Plain-Language Outlook + Feed Age */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--text)]">
                      <Clock className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                      {transferSummary}
                    </span>
                    <span>Updated {formatFeedAge(journey.updatedAt)}</span>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={isFinished ? "outline" : "primary"}
                        onClick={() => onOpenJourney(journey)}
                      >
                        <span>
                          {isFinished
                            ? "View Summary"
                            : isAlert
                              ? "Recovery Advisory"
                              : "Open Live View"}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>

                      {!isFinished ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isRechecking}
                          onClick={() => onRecheckJourney(journey)}
                        >
                          <RefreshCw
                            className={cn("h-3.5 w-3.5", isRechecking && "animate-spin")}
                            aria-hidden="true"
                          />
                          <span>{isRechecking ? "Checking..." : "Re-check"}</span>
                        </Button>
                      ) : null}
                    </div>

                    {confirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            onRemoveJourney(journey.tripId);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(journey.tripId)}
                        aria-label={`Remove journey ${journey.train1No} to ${journey.train2No}`}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--kr-critical-bg)] hover:text-[var(--kr-critical)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

