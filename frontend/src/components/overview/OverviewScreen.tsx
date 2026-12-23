import {
  ArrowRight,
  CloudFog,
  Compass,
  GitBranch,
  Radar,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { RailHeroIllustration } from "@/components/overview/RailHeroIllustration";
const JunctionStationStory = lazy(() =>
  import("@/components/three/JunctionStationStory").then((m) => ({
    default: m.JunctionStationStory,
  })),
);
import { NlpStatusCard } from "@/components/railway/NlpStatusCard";
import { resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
import { Badge } from "@/components/ui/badge";
import { BorderBeamSearch } from "@/components/ui/border-beam-search";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { COMMUTER_OFFLINE_MESSAGE } from "@/api/client";
import { useAppMode } from "@/context/AppModeContext";
import type { BackendStationSummary, BackendTripSummary } from "@/api/kernelraise";

export interface OverviewScreenProps {
  onGoToJourney: () => void;
  onGoToRadar: () => void;
  onOpenDemoControl: () => void;
  trips?: BackendTripSummary[];
  stations?: BackendStationSummary[];
  hasApiBaseUrl?: boolean;
  isLoadingCatalog?: boolean;
  catalogError?: string | null;
  onRetryCatalog?: () => void;
  onOpenConnectionSettings?: () => void;
  onSelectTrip?: (trip: BackendTripSummary) => void;
}

function mapTripsToDepartureRows(
  trips: BackendTripSummary[],
  stations: BackendStationSummary[],
): DepartureRow[] {
  return trips.map((trip) => {
    const speeds = trip.recentSpeedsKmh ?? [];
    const avgSpeed =
      speeds.length > 0
        ? Math.round(speeds.reduce((sum, s) => sum + s, 0) / speeds.length)
        : 0;
    const station = stations.find((s) => s.stationCode === trip.stationCode);
    const trainName = resolveTrainName(trip.train1No);
    const stationTitle = resolveStationDisplayName(trip.stationCode, station?.stationName);
    const statusMap: Record<string, DepartureRow["status"]> = {
      SAFE: "ON TIME",
      AT_RISK: "DELAYED",
      CRITICAL: "DELAYED",
    };

    return {
      time: trip.estimatedArrival ?? "--:--",
      train: trip.train1No,
      trainName,
      route: `${stationTitle} (${trip.stationCode})`,
      destination: `${trainName} (${stationTitle})`,
      gate: `PF ${trip.toPlatform ?? "-"}`,
      speed: avgSpeed,
      status: statusMap[trip.status ?? "SAFE"] ?? "ON TIME",
    };
  });
}

function conciseErrorReason(raw: string): string {
  const httpMatch = raw.match(/HTTP\s+(\d{3})/i);
  if (httpMatch) return `HTTP ${httpMatch[1]}`;
  if (/timed?\s*out/i.test(raw)) return "Timeout";
  if (/network|cors|failed to fetch/i.test(raw)) return "Network error";
  return raw.length > 72 ? `${raw.slice(0, 69)}…` : raw;
}

function toTitleCaseStation(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/\b([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

export function OverviewScreen({
  onGoToJourney,
  onGoToRadar,
  onOpenDemoControl,
  trips = [],
  stations = [],
  hasApiBaseUrl = false,
  isLoadingCatalog = false,
  catalogError = null,
  onRetryCatalog,
  onOpenConnectionSettings,
}: OverviewScreenProps) {
  const { isOps } = useAppMode();
  const [searchQuery, setSearchQuery] = useState("");
  const matchingCorridors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips
      .filter((trip) => {
        if (!q) return true;
        const name1 = resolveTrainName(trip.train1No);
        const name2 = resolveTrainName(trip.train2No);
        const stationName = stations.find((s) => s.stationCode === trip.stationCode)?.stationName ?? "";
        return `${trip.train1No} ${name1} ${trip.train2No} ${name2} ${trip.stationCode} ${stationName}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 4);
  }, [searchQuery, trips, stations]);

  const liveBoardRows = useMemo(() => mapTripsToDepartureRows(trips, stations), [trips, stations]);
  const livePreviewTrip = trips[0];
  const livePreviewVelocity = livePreviewTrip?.recentSpeedsKmh?.length
    ? Math.round(
      livePreviewTrip.recentSpeedsKmh.reduce((sum, speed) => sum + speed, 0) /
      livePreviewTrip.recentSpeedsKmh.length,
    )
    : null;

  const filteredDepartureRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return liveBoardRows;
    return liveBoardRows.filter((row) =>
      `${row.time} ${row.train ?? ""} ${row.route ?? ""} ${row.destination} ${row.gate} ${row.status}`
        .toLowerCase()
        .includes(q),
    );
  }, [liveBoardRows, searchQuery]);

  return (
    <div className="flex min-w-0 w-full max-w-full flex-col gap-8">
      {/* 1. Hero Ribbon (Atmospheric Mist Wash) */}
      <section
        aria-labelledby="overview-hero-heading"
        style={{ backgroundImage: "var(--mist-gradient)" }}
        className="min-w-0 w-full max-w-full overflow-hidden rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)] sm:p-7"
      >
        <div className="grid min-w-0 w-full items-center gap-7 lg:grid-cols-12">
          <div className="flex min-w-0 w-full flex-col gap-4 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">Winter Corridor Advisory</Badge>
              <Badge tone="neutral">Live Transfer Intelligence</Badge>
            </div>

            <h1
              id="overview-hero-heading"
              className="font-[family-name:var(--kr-font-display)] text-3xl leading-[1.12] font-bold tracking-tight text-[var(--text)] sm:text-4xl"
            >
              Calm, predictive rail transfers through winter fog.
            </h1>

            <p className="max-w-xl text-[15px] leading-relaxed text-[var(--text-muted)] sm:text-base">
              FogLine monitors inbound locomotive speed across foggy corridors, scales platform walks for passenger mobility, and prepares onward fallback connections before your buffer runs out.
            </p>

            {/* Paired Solid + Outlined CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="lg" variant="primary" onClick={onGoToJourney}>
                <span>Configure Journey</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button size="lg" variant="outline" onClick={onGoToRadar}>
                <Radar className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
                <span>Open Fog Radar</span>
              </Button>
              {isOps ? (
                <Button size="lg" variant="ghost" onClick={onOpenDemoControl}>
                  <span>Demo Control</span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className="min-w-0 w-full lg:col-span-6">
            <RailHeroIllustration
              telemetryBadge={isOps ? "Backend powered" : "Live telemetry"}
              train1={livePreviewTrip?.train1No}
              train2={livePreviewTrip?.train2No}
              station={livePreviewTrip?.stationCode}
              fallbackTrainNo={livePreviewTrip?.fallback?.trainNo ?? null}
            />
          </div>
        </div>
      </section>

      {/* 2. 4 Clean Metric Strip Items (Borderless / Hairline Dividers) */}
      <section aria-label="Corridor operating baselines" className="min-w-0 w-full">
        <dl className="grid min-w-0 w-full grid-cols-2 divide-y divide-[var(--border)] border-y border-[var(--border)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="min-w-0 px-3 py-3 sm:px-4 sm:py-4 sm:first:pl-1">
            <dt className="truncate text-xs font-medium text-[var(--text-muted)]">Supported Hubs</dt>
            <dd className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-telemetry sm:text-2xl">
              {stations.length}
            </dd>
          </div>
          <div className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
            <dt className="truncate text-xs font-medium text-[var(--text-muted)]">Peak Fog Hours</dt>
            <dd className="mt-1 font-mono text-base font-bold text-[var(--text)] tabular-telemetry sm:text-xl">
              23:00–07:00 IST
            </dd>
          </div>
          <div className="min-w-0 px-3 py-3 sm:px-4 sm:py-4">
            <dt className="truncate text-xs font-medium text-[var(--text-muted)]">Live Weather</dt>
            <dd className="mt-1 text-base font-bold text-[var(--text)] sm:text-xl">
              Auto-Detected
            </dd>
          </div>
          <div className="min-w-0 px-3 py-3 sm:px-4 sm:py-4 sm:last:pr-1">
            <dt className="truncate text-xs font-medium text-[var(--text-muted)]">Walk Assistance</dt>
            <dd className="mt-1 text-base font-bold text-[var(--text)] sm:text-xl">
              3 Mobility Modes
            </dd>
          </div>
        </dl>
      </section>

      {/* 3. 12-Column Middle Grid: Departure Board (8 cols) + Cab Speedometer (4 cols) */}
      <section aria-labelledby="overview-telemetry-heading" className="flex flex-col gap-5">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="text-xs font-semibold tracking-wide text-[var(--action)]">
              Live Corridor Preview
            </span>
            <h2
              id="overview-telemetry-heading"
              className="mt-0.5 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-[var(--text)]"
            >
              Monitored Trains &amp; Live Status
            </h2>
          </div>
        </div>

        <div className="grid min-w-0 w-full items-start gap-6 lg:grid-cols-12">
          {/* 8 cols: Search + 6-col Departure Board + Corridor Quick-Select Chips */}
          <div className="flex min-w-0 w-full flex-col gap-3.5 lg:col-span-8">
            {isLoadingCatalog ? (
              <p role="status" className="text-xs text-[var(--text-muted)]">
                Loading live corridor schedules...
              </p>
            ) : catalogError && trips.length > 0 ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-3 py-2 text-xs text-[var(--text)]"
              >
                <span>
                  Feed delayed — showing last snapshot ({conciseErrorReason(catalogError)})
                </span>
                {onRetryCatalog ? (
                  <Button size="sm" variant="outline" onClick={onRetryCatalog}>
                    Retry
                  </Button>
                ) : null}
              </div>
            ) : null}
            <BorderBeamSearch
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search by train name, number, or station..."
              shortcutHint="Search"
              aria-label="Search monitored train corridors"
            />

            {filteredDepartureRows.length > 0 ? (
              <TrainDepartureBoard
                title="LIVE CORRIDOR · MONITORED TRIPS"
                rows={filteredDepartureRows}
              />
            ) : (
              <div className="rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center text-sm text-[var(--text-muted)]">
                {isLoadingCatalog ? (
                  <p>Loading live monitored trips...</p>
                ) : catalogError ? (
                  <div className="flex flex-col items-center gap-3">
                    <p className="text-[var(--text)]">
                      {isOps
                        ? `Unable to load live schedules (${conciseErrorReason(catalogError)}).`
                        : `${COMMUTER_OFFLINE_MESSAGE} (${conciseErrorReason(catalogError)})`}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {onRetryCatalog ? (
                        <Button size="sm" variant="primary" onClick={onRetryCatalog}>
                          Retry
                        </Button>
                      ) : null}
                      {isOps && !hasApiBaseUrl && onOpenConnectionSettings ? (
                        <Button size="sm" variant="outline" onClick={onOpenConnectionSettings}>
                          Connect API
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : liveBoardRows.length === 0 ? (
                  <div className="flex flex-col items-center gap-3">
                    <p>
                      {isOps
                        ? hasApiBaseUrl
                          ? "No active monitored trips returned from the backend yet. Configure a journey to start monitoring."
                          : "Connect your backend API URL to load live monitored trips from DynamoDB."
                        : "No active monitored trips yet. Configure a journey to start monitoring."}
                    </p>
                    {isOps && !hasApiBaseUrl && onOpenConnectionSettings ? (
                      <Button size="sm" variant="outline" onClick={onOpenConnectionSettings}>
                        Connect API
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={onGoToJourney}>
                        Configure Journey
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    No departure row matched &ldquo;{searchQuery}&rdquo;. Clear search or configure a custom journey.
                  </>
                )}
              </div>
            )}

            {matchingCorridors.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">Quick corridors:</span>
                {matchingCorridors.map((train) => (
                  <button
                    key={train.tripId}
                    type="button"
                    onClick={onGoToJourney}
                    className="inline-flex max-w-full shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-3 py-1 text-xs text-[var(--text)] transition-colors hover:border-[var(--action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                  >
                    <TrainFront className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
                    <span className="font-semibold text-[var(--text)]">{resolveTrainName(train.train1No)}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                      · {train.train1No}
                    </span>
                  </button>
                ))}
              </div>
            ) : trips.length > 0 && searchQuery.trim().length > 0 && !catalogError ? (
              <p className="text-xs text-[var(--text-muted)]">
                No active corridor matched &ldquo;{searchQuery}&rdquo;. Use Journey to enter custom train IDs.
              </p>
            ) : null}
          </div>

          {/* 4 cols: Plain-Language Live Journey Status */}
          <Card className="flex min-w-0 w-full max-w-full flex-col justify-between overflow-hidden lg:col-span-4">
            <CardHeader className="pb-2">
              <CardTitle>Live Journey Status</CardTitle>
              <CardDescription>
                Plain-language connection outlook
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 pt-1">
              <NlpStatusCard
                status={livePreviewTrip?.status ?? "SAFE"}
                stationName={resolveStationDisplayName(
                  livePreviewTrip?.stationCode,
                  stations.find((s) => s.stationCode === livePreviewTrip?.stationCode)?.stationName,
                )}
                train1Name={livePreviewTrip ? resolveTrainName(livePreviewTrip.train1No) : undefined}
                train1No={livePreviewTrip?.train1No}
                inFogCorridor={Boolean(livePreviewTrip?.inFogCorridor)}
                velocityKmh={livePreviewVelocity}
                remainingBufferMins={livePreviewTrip?.effectiveBufferMins ?? null}
              />
            </CardContent>
          </Card>
        </div>

        {/* Track Engine Schematic */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Track Block, Signal Mast &amp; Turnout Switch</CardTitle>
                <CardDescription>
                  Live locomotive progression into interchange platform transfer
                </CardDescription>
              </div>
              <Badge tone="neutral">
                <span className="font-mono tabular-telemetry">{stations.length}</span>
                <span>Monitored Hubs</span>
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Suspense
              fallback={
                <div className="flex h-[320px] w-full items-center justify-center rounded-xl border border-[#C8DCE5] bg-[#DCECF8] text-xs font-medium text-[#102F46]">
                  Loading 3D Junction view…
                </div>
              }
            >
              <JunctionStationStory
                train1={livePreviewTrip?.train1No ?? "--"}
                train2={livePreviewTrip?.train2No ?? "--"}
                station={livePreviewTrip?.stationCode ?? "--"}
                fallbackTrainNo={livePreviewTrip?.fallback?.trainNo ?? null}
                status={livePreviewTrip?.status ?? "SAFE"}
                fogVelocityKmh={livePreviewVelocity}
                transferMinutes={livePreviewTrip?.effectiveBufferMins ?? null}
              />
            </Suspense>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs font-medium text-[var(--text-muted)]">Fog-belt hubs:</span>
              {stations.map((hub) => (
                <span
                  key={hub.stationCode}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-mist)]/70 px-2.5 py-0.5 text-xs text-[var(--text)]"
                >
                  <strong className="font-mono font-semibold text-[var(--action)] tabular-telemetry">
                    {hub.stationCode}
                  </strong>
                  <span>{toTitleCaseStation(hub.stationName)}</span>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 4. Core Capabilities Grid */}
      <section aria-labelledby="overview-capabilities-heading" className="flex flex-col gap-4">
        <div>
          <span className="text-xs font-semibold tracking-wide text-[var(--action)]">
            Transfer Safeguards
          </span>
          <h2
            id="overview-capabilities-heading"
            className="mt-0.5 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-[var(--text)]"
          >
            Built for winter railway transfer decisions
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Fog Velocity Modeling",
              desc: "Tracks real-time inbound speed degradation across fog-affected track blocks.",
              Icon: CloudFog,
            },
            {
              title: "Mobility-Aware Transfers",
              desc: "Accounts for Solo (1.0x), Heavy Luggage (1.3x), and Assisted (1.8x) station walks.",
              Icon: Compass,
            },
            {
              title: "Grounded Risk Engine",
              desc: "SAFE, AT RISK, and CRITICAL states come directly from live corridor calculations.",
              Icon: ShieldCheck,
            },
            {
              title: "Contextual Fallbacks",
              desc: "Surfaces alternative onward rail and bus services the moment a connection tightens.",
              Icon: GitBranch,
            },
          ].map((cap) => {
            const Icon = cap.Icon;
            return (
              <Card key={cap.title}>
                <CardHeader className="pb-2">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-mist)] text-[var(--action)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <CardTitle className="mt-2 text-base">{cap.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">{cap.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>


      {/* 6. FogLine Station Wordmark Footer */}
      <footer className="flex flex-col items-start justify-between gap-4 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-mist)]/55 px-6 py-5 sm:flex-row sm:items-center">
        <div>
          <div className="font-[family-name:var(--kr-font-display)] text-xl font-extrabold tracking-tight">
            <span className="text-[var(--text)]">Fog</span>
            <span className="text-[var(--action)]">Line</span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Winter Railway Connection Risk Monitoring &amp; Fallback Dispatch Intelligence
          </p>
        </div>
        <Button variant="primary" onClick={onGoToJourney}>
          <span>Start Monitoring Journey</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </footer>
    </div>
  );
}
