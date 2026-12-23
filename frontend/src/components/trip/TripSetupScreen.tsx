import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Sparkles,
  TrainFront,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { COMMUTER_OFFLINE_MESSAGE } from "@/api/client";
import { MobilitySelector } from "@/components/trip/MobilitySelector";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { RailLoader } from "@/components/ui/rail-loader";
import { useAppMode } from "@/context/AppModeContext";
import {
  resolveJourney,
  type BackendStationSummary,
  type BackendTripSummary,
  type ResolveJourneySuccess,
} from "@/api/kernelraise";
import { getKnownTrainDirectory, resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
import type { CreateTripPayload, MobilityLevel } from "@/types/api";

export interface TripSetupScreenProps {
  isSubmitting: boolean;
  submitError: string | null;
  onSubmitTrip: (payload: CreateTripPayload) => Promise<void>;
  onOpenConnectionSettings: () => void;
  hasApiBaseUrl: boolean;
  trips?: BackendTripSummary[];
  stations?: BackendStationSummary[];
  isLoadingCatalog?: boolean;
  catalogError?: string | null;
}

function format24h(value: string | undefined | null): string {
  if (!value) return "--:--";
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return value.trim();
  const h = match[1].padStart(2, "0");
  const m = match[2];
  return `${h}:${m}`;
}

interface FormErrors {
  train1?: string;
  train2?: string;
  journeyDate?: string;
  trip?: string;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function TripSetupScreen({
  isSubmitting,
  submitError,
  onSubmitTrip,
  onOpenConnectionSettings,
  hasApiBaseUrl,
  trips = [],
  stations = [],
  isLoadingCatalog = false,
  catalogError = null,
}: TripSetupScreenProps) {
  const { isOps } = useAppMode();
  const [train1, setTrain1] = useState("");
  const [train2, setTrain2] = useState("");
  const [station, setStation] = useState("");
  const [scheduledArrival, setScheduledArrival] = useState("");
  const [scheduledDeparture, setScheduledDeparture] = useState("");
  const [journeyDate, setJourneyDate] = useState(getTodayIsoDate);
  const [mobility, setMobility] = useState<MobilityLevel>("HEAVY_LUGGAGE");
  const [errors, setErrors] = useState<FormErrors>({});
  const [offlineSubmitError, setOfflineSubmitError] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState<ResolveJourneySuccess | null>(null);
  const resolveSeqRef = useRef(0);
  const [resolveLatencyMs, setResolveLatencyMs] = useState<number | null>(null);
  const [assistantState, setAssistantState] = useState<{
    tone: "neutral" | "success" | "error";
    errorCode?: string;
    message: string;
  } | null>(null);
  const [liveFromPlatform, setLiveFromPlatform] = useState<number | undefined>(undefined);
  const [liveToPlatform, setLiveToPlatform] = useState<number | undefined>(undefined);
  const [liveSpeeds, setLiveSpeeds] = useState<number[] | undefined>(undefined);
  const [liveInFog, setLiveInFog] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    if (hasApiBaseUrl) {
      setOfflineSubmitError(false);
    }
  }, [hasApiBaseUrl]);

  useEffect(() => {
    if (train1 || train2 || station) return;
    const liveTrip = trips[0];
    if (liveTrip) {
      setTrain1(liveTrip.train1No);
      setTrain2(liveTrip.train2No);
      setStation(liveTrip.stationCode);
      setScheduledArrival(liveTrip.estimatedArrival ?? "");
      setScheduledDeparture(liveTrip.scheduledDeparture ?? "");
    }
  }, [trips, train1, train2, station]);

  useEffect(() => {
    const t1 = train1.trim();
    const t2 = train2.trim();
    const isValidTrainQuery = (q: string) => {
      if (q.length < 3) return false;
      if (/^\d+$/.test(q)) return q.length >= 4 && q.length <= 5;
      return true;
    };
    const isValidIsoDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

    if (!t1 || !t2) {
      setResolving(false);
      setResolved(null);
      setAssistantState(null);
      return;
    }
    if (!isValidTrainQuery(t1) || !isValidTrainQuery(t2)) {
      setResolving(false);
      setResolved(null);
      setAssistantState({
        tone: "neutral",
        message: "Enter a 4–5 digit train number or full train name for both legs.",
      });
      return;
    }
    if (!isValidIsoDate(journeyDate)) {
      setResolving(false);
      setResolved(null);
      setAssistantState({
        tone: "error",
        errorCode: "INVALID_DATE",
        message: "Please select a valid journey date (YYYY-MM-DD).",
      });
      return;
    }
    if (t1.toLowerCase() === t2.toLowerCase()) {
      setResolving(false);
      setResolved(null);
      setAssistantState({
        tone: "error",
        errorCode: "SAME_TRAIN_SELECTED",
        message:
          "Inbound and connecting trains must be different. Please choose two separate train numbers to resolve your transfer.",
      });
      return;
    }
    if (!hasApiBaseUrl) {
      setResolving(false);
      setResolved(null);
      setAssistantState({
        tone: "error",
        errorCode: "RAIL_API_UNAVAILABLE",
        message:
          "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
      });
      return;
    }

    const seq = ++resolveSeqRef.current;
    const controller = new AbortController();
    setResolving(true);
    setResolved(null);
    setStation("");
    setScheduledArrival("");
    setScheduledDeparture("");
    setLiveFromPlatform(undefined);
    setLiveToPlatform(undefined);
    setAssistantState({
      tone: "neutral",
      message: `Checking live routes and winter visibility for Train ${t1} and Train ${t2}...`,
    });

    const timerId = window.setTimeout(() => {
      void resolveJourney(
        {
          train1Query: t1,
          train2Query: t2,
          journeyDate,
          mobility,
        },
        controller.signal,
      )
        .then((res) => {
          if (controller.signal.aborted || seq !== resolveSeqRef.current) return;
          setResolving(false);
          setResolveLatencyMs(res.latencyMs);
          if (res.ok) {
            setResolved(res.data);
            setStation(res.data.stationCode);
            setScheduledArrival(format24h(res.data.estimatedArrival));
            setScheduledDeparture(format24h(res.data.scheduledDeparture));
            setLiveFromPlatform(res.data.fromPlatform);
            setLiveToPlatform(res.data.toPlatform);
            setLiveSpeeds(res.data.recentSpeedsKmh);
            setLiveInFog(res.data.inFogCorridor);
            setAssistantState({
              tone: "success",
              message: res.data.assistantMessage,
            });
          } else {
            setResolved(null);
            setAssistantState({
              tone: "error",
              errorCode: res.errorCode,
              message: res.message,
            });
          }
        })
        .catch((err: unknown) => {
          if (
            controller.signal.aborted ||
            seq !== resolveSeqRef.current ||
            err === "superseded" ||
            (err instanceof Error && err.name === "AbortError")
          ) {
            return;
          }
          setResolving(false);
        });
    }, 400);

    return () => {
      window.clearTimeout(timerId);
      controller.abort("superseded");
    };
  }, [train1, train2, journeyDate, mobility, hasApiBaseUrl]);

  const trainOptions = useMemo(() => {
    const byNo = new Map<string, { value: string; label: string; sublabel: string; keywords: string[] }>();
    for (const trip of trips) {
      for (const num of [trip.train1No, trip.train2No]) {
        if (!byNo.has(num)) {
          const name = resolveTrainName(num);
          byNo.set(num, {
            value: num,
            label: name,
            sublabel: `Train ${num}`,
            keywords: [name, num],
          });
        }
      }
    }
    for (const entry of getKnownTrainDirectory()) {
      if (!byNo.has(entry.number)) {
        byNo.set(entry.number, {
          value: entry.number,
          label: entry.name,
          sublabel: `Train ${entry.number}`,
          keywords: [entry.name, entry.number],
        });
      }
    }
    return Array.from(byNo.values());
  }, [trips]);

  const train1Options = trainOptions;
  const train2Options = trainOptions;
  const stationMeta = useMemo(
    () => stations.find((s) => s.stationCode === station),
    [station, stations],
  );

  const handleTrain1Change = (value: string) => {
    setTrain1(value);
    setOfflineSubmitError(false);
    setErrors((prev) => ({ ...prev, train1: undefined, trip: undefined }));
  };

  const handleTrain2Change = (value: string) => {
    setTrain2(value);
    setOfflineSubmitError(false);
    setErrors((prev) => ({ ...prev, train2: undefined, trip: undefined }));
  };

  const validate = (nextTrain1: string, nextTrain2: string, nextDate: string) => {
    const nextErrors: FormErrors = {};
    if (!nextTrain1.trim()) nextErrors.train1 = "Select an inbound Train 1.";
    if (!nextTrain2.trim()) nextErrors.train2 = "Select an onward Train 2.";
    if (nextTrain1 && nextTrain2 && nextTrain1 === nextTrain2) {
      nextErrors.train2 = "Connecting train must differ from inbound Train 1.";
    }
    if (!nextDate.trim()) nextErrors.journeyDate = "Select a journey date.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setOfflineSubmitError(false);
    if (!validate(train1, train2, journeyDate)) return;

    if (!hasApiBaseUrl) {
      if (isOps) {
        onOpenConnectionSettings();
      } else {
        setOfflineSubmitError(true);
      }
      return;
    }

    if (!resolved) return;

    const effectiveArrival = format24h(resolved.estimatedArrival);
    const effectiveDeparture = format24h(resolved.scheduledDeparture);
    const parsedHour = Number.parseInt(effectiveArrival.split(":")[0] ?? "", 10);

    await onSubmitTrip({
      trip_id: `CUSTOM-${train1.trim()}-${train2.trim()}-${resolved.stationCode}`,
      train_1: train1.trim(),
      train_2: train2.trim(),
      interchange_station: resolved.stationCode,
      stationName: resolved.stationName ?? undefined,
      lat: resolved.lat ?? undefined,
      lon: resolved.lon ?? undefined,
      mobility_level: mobility,
      journey_date: journeyDate,
      scheduled_arrival: effectiveArrival,
      scheduled_departure: effectiveDeparture,
      fromPlatform: liveFromPlatform ?? resolved.fromPlatform,
      toPlatform: liveToPlatform ?? resolved.toPlatform,
      recentSpeedsKmh: liveSpeeds ?? resolved.recentSpeedsKmh,
      inFogCorridor: liveInFog ?? resolved.inFogCorridor,
      currentHourIst: Number.isFinite(parsedHour) ? parsedHour : 12,
      train1Route: resolved.train1Route,
      train2Route: resolved.train2Route,
    });
  };

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[var(--action)]">
            Multi-Leg Connection Setup
          </p>
          <h1 className="mt-0.5 font-[family-name:var(--kr-font-display)] text-2xl font-bold tracking-tight text-[var(--text)] sm:text-[26px]">
            Configure Your Rail Transfer
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-muted)]">
            Select your inbound and connecting trains, interchange hub, and passenger mobility profile.
          </p>
        </div>
      </div>

      {/* Single Compact Inline API URL Callout (Ops / AWS only) */}
      {isOps && !hasApiBaseUrl ? (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-mist)] px-4 py-3 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--text)] sm:items-center">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kr-at-risk)] sm:mt-0" aria-hidden="true" />
            <span>
              Backend API endpoint is unset. Connect your API Gateway URL before evaluating a monitored trip.
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenConnectionSettings}>
            Connect API
          </Button>
        </div>
      ) : null}

      {isLoadingCatalog ? (
        <div role="status" className="rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-mist)] px-4 py-3 text-sm text-[var(--text-muted)]">
          Loading live trips and stations...
        </div>
      ) : catalogError && !assistantState ? (
        <div role="alert" className="rounded-[var(--kr-radius-card)] border border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] px-4 py-3 text-sm text-[var(--text)]">
          {isOps ? catalogError : COMMUTER_OFFLINE_MESSAGE}
        </div>
      ) : null}

      {/* Modern Boarding Pass Composer */}
      <div className="w-full min-w-0 max-w-full overflow-hidden rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--kr-shadow-card)]">
        {/* Soft --surface-mist Boarding-Pass Header Strip */}
        <div className="flex flex-col gap-4 rounded-t-[calc(var(--kr-radius-card)-1px)] border-b border-[var(--border)] bg-[var(--surface-mist)] px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                Digital Boarding Pass Composer
              </span>
              <div className="mt-0.5 text-sm font-semibold text-[var(--text)]">
                {stationMeta ? `${stationMeta.stationName} (${stationMeta.stationCode})` : station || "Interchange Hub"}
              </div>
            </div>
          </div>

          {/* Live Train 1 -> Station -> Train 2 Single-Line Track Connector */}
          <div
            aria-label="Live route preview"
            className="flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5"
          >
            <div className="flex shrink-0 items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--action)]" aria-hidden="true" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[var(--text)]">
                  {train1 ? resolveTrainName(train1, resolved?.train1Name) : "Select Inbound Train"}
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                  {train1 ? `· ${train1} · ` : ""}Arr {format24h(scheduledArrival)}
                </div>
              </div>
            </div>

            <div className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />

            <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-1">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <span className="text-xs font-bold text-[var(--action)]">
                {station ? resolveStationDisplayName(station, stationMeta?.stationName) : "—"}
              </span>
            </div>

            <div className="h-px flex-1 border-t border-dashed border-[var(--text-muted)]/50" aria-hidden="true" />

            <div className="flex shrink-0 items-center gap-2 text-right">
              <div className="leading-tight">
                <div className="text-xs font-bold text-[var(--text)]">
                  {train2 ? resolveTrainName(train2, resolved?.train2Name) : "Select Connecting Train"}
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                  {train2 ? `· ${train2} · ` : ""}Dep {format24h(scheduledDeparture)}
                </div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full border-2 border-[var(--action)] bg-[var(--surface)]" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* Crisp --surface Body & Sticky Bottom Summary Bar */}
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex min-w-0 w-full flex-col">
          <div className="flex min-w-0 w-full flex-col gap-5 p-4 sm:p-5">
            <div className="grid min-w-0 w-full gap-4 md:grid-cols-3">
              <Combobox
                id="train-1-select"
                label="Inbound Train (Train 1)"
                placeholder="Search or enter train..."
                searchPlaceholder="Type train number or name..."
                options={train1Options}
                value={train1}
                onChange={handleTrain1Change}
                disabled={isSubmitting}
                error={errors.train1}
                allowCustomValue
                icon={<TrainFront className="h-4 w-4" aria-hidden="true" />}
              />

              <Combobox
                id="train-2-select"
                label="Connecting Train (Train 2)"
                placeholder="Search or enter train..."
                searchPlaceholder="Type train number or name..."
                options={train2Options}
                value={train2}
                onChange={handleTrain2Change}
                disabled={isSubmitting}
                error={errors.train2}
                allowCustomValue
                icon={<TrainFront className="h-4 w-4" aria-hidden="true" />}
              />

              <div className="flex min-w-0 w-full flex-col gap-1.5">
                <label
                  htmlFor="journey-date"
                  className="text-xs font-semibold tracking-wide text-[var(--text-muted)]"
                >
                  Journey Date
                </label>
                <div className="relative flex min-w-0 w-full items-center">
                  <Calendar
                    className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="journey-date"
                    type="date"
                    value={journeyDate}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setJourneyDate(e.target.value);
                      setOfflineSubmitError(false);
                      setErrors((prev) => ({ ...prev, journeyDate: undefined }));
                    }}
                    className="box-border min-h-11 w-full min-w-0 max-w-full rounded-[10px] border border-[var(--border)] bg-[var(--surface)] pr-3.5 pl-10 font-mono text-sm text-[var(--text)] tabular-telemetry transition-colors hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:opacity-50"
                  />
                </div>
                {errors.journeyDate ? (
                  <p role="alert" className="text-xs text-[var(--kr-critical)]">
                    {errors.journeyDate}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Auto-Populated Read-Only Transfer Preview Chips */}
            <div
              aria-label="Auto-resolved transfer details"
              className="grid min-w-0 w-full gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)]/55 p-3.5 sm:grid-cols-4"
            >
              <div className="flex min-w-0 flex-col gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                  <MapPin className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                  Interchange Hub
                </span>
                <span className="truncate font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
                  {resolved
                    ? resolved.transferType === "cross-terminal" &&
                      resolved.fromStationCode &&
                      resolved.toStationCode
                      ? `${resolved.fromStationCode} → ${resolved.toStationCode} (~${(resolved.transferDistanceKm ?? 0).toFixed(1)} km city transfer)`
                      : `${resolved.stationName} (${resolved.stationCode})`
                    : "—"}
                </span>
              </div>

              <div className="flex flex-col gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                  <Clock className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                  T1 Arrival (24h)
                </span>
                <span className="font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
                  {resolved ? format24h(resolved.estimatedArrival) : "--:--"}
                </span>
              </div>

              <div className="flex flex-col gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                  <Clock className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                  T2 Departure (24h)
                </span>
                <span className="font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
                  {resolved ? format24h(resolved.scheduledDeparture) : "--:--"}
                </span>
              </div>

              <div className="flex flex-col gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                  Platforms
                </span>
                <span className="font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
                  {resolved ? `PF ${resolved.fromPlatform} → PF ${resolved.toPlatform}` : "PF — → PF —"}
                </span>
              </div>
            </div>

            {/* FogLine Assistant Message Card */}
            {assistantState ? (
              <div
                role={assistantState.tone === "error" ? "alert" : "status"}
                className={
                  assistantState.tone === "error"
                    ? "flex items-start gap-2.5 rounded-[12px] border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-4 py-3 text-sm text-[var(--text)]"
                    : assistantState.tone === "success"
                      ? "flex items-start gap-2.5 rounded-[12px] border border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] px-4 py-3 text-sm text-[var(--text)]"
                      : "flex items-start gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)] px-4 py-3 text-sm text-[var(--text)]"
                }
              >
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--action)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                    <span>FogLine Assistant</span>
                    {isOps && assistantState.errorCode ? (
                      <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text)]">
                        {assistantState.errorCode}
                      </span>
                    ) : null}
                    {isOps && typeof resolveLatencyMs === "number" ? (
                      <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-telemetry">
                        {resolveLatencyMs} ms
                      </span>
                    ) : null}
                    {isOps && resolved?.secretsLoaded ? (
                      <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--kr-safe)]">
                        Secrets: AWS SM Loaded
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text)]">
                    {assistantState.message}
                  </p>
                </div>
              </div>
            ) : null}

            <MobilitySelector
              value={mobility}
              onChange={(nextMobility) => {
                setMobility(nextMobility);
                setOfflineSubmitError(false);
              }}
              disabled={isSubmitting}
            />

            {/* Deduplicated error banner: in Ops mode suppressed when !hasApiBaseUrl so two stacked banners never appear */}
            {(!isOps && (Boolean(submitError) || offlineSubmitError)) ||
            (isOps && hasApiBaseUrl && Boolean(submitError)) ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[10px] border border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] px-4 py-3 text-sm text-[var(--kr-critical)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-[var(--text)]">Unable to start monitoring</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--kr-critical)]">
                    {isOps ? submitError : COMMUTER_OFFLINE_MESSAGE}
                  </p>
                </div>
              </div>
            ) : null}
            {errors.trip ? (
              <p role="alert" className="text-xs text-[var(--kr-critical)]">
                {errors.trip}
              </p>
            ) : null}
          </div>

          {/* Sticky Bottom Summary Bar */}
          <div className="sticky bottom-0 z-20 flex flex-col justify-between gap-3 rounded-b-[calc(var(--kr-radius-card)-1px)] border-t border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3.5 backdrop-blur-sm sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text)]">Itinerary:</span>
              <span>
                {train1 ? resolveTrainName(train1, resolved?.train1Name) : "—"} (
                <span className="font-mono tabular-telemetry">{format24h(scheduledArrival)}</span>)
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
              <span className="font-bold text-[var(--action)]">
                {station ? resolveStationDisplayName(station, stationMeta?.stationName) : "—"}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
              <span>
                {train2 ? resolveTrainName(train2, resolved?.train2Name) : "—"} (
                <span className="font-mono tabular-telemetry">{format24h(scheduledDeparture)}</span>)
              </span>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSubmitting || resolving || (hasApiBaseUrl && !resolved)}
              className="w-full sm:w-auto"
            >
              {isSubmitting ? (
                <>
                  <RailLoader size="sm" />
                  <span>Connecting to Radar...</span>
                </>
              ) : (
                <>
                  <span>Monitor My Connection</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
