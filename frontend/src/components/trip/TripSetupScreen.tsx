import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Clock,
  CloudFog,
  MapPin,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { MobilitySelector } from "@/components/trip/MobilitySelector";
import { BorderBeamSearch } from "@/components/ui/border-beam-search";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { RailLoader } from "@/components/ui/rail-loader";
import {
  DEMO_TRIP_PRESETS,
  STATION_COMBOBOX_OPTIONS,
  TRAIN_1_COMBOBOX_OPTIONS,
  TRAIN_1_OPTIONS,
  TRAIN_2_COMBOBOX_OPTIONS,
  TRAIN_2_OPTIONS,
} from "@/data/railwayReference";
import type { CreateTripPayload, MobilityLevel } from "@/types/api";

export interface TripSetupScreenProps {
  isSubmitting: boolean;
  submitError: string | null;
  onSubmitTrip: (payload: CreateTripPayload) => Promise<void>;
  onOpenConnectionSettings: () => void;
  hasApiBaseUrl: boolean;
}

interface FormErrors {
  train1?: string;
  train2?: string;
  station?: string;
  journeyDate?: string;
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
}: TripSetupScreenProps) {
  const [train1, setTrain1] = useState("12002");
  const [train2, setTrain2] = useState("12452");
  const [station, setStation] = useState("CNB");
  const [scheduledArrival, setScheduledArrival] = useState("08:05");
  const [scheduledDeparture, setScheduledDeparture] = useState("08:30");
  const [journeyDate, setJourneyDate] = useState(getTodayIsoDate);
  const [mobility, setMobility] = useState<MobilityLevel>("HEAVY_LUGGAGE");
  const [presetTag, setPresetTag] = useState<CreateTripPayload["preset"]>(undefined);
  const [corridorFilter, setCorridorFilter] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});

  const filteredTrain1Options = useMemo(() => {
    const q = corridorFilter.trim().toLowerCase();
    if (!q) return TRAIN_1_COMBOBOX_OPTIONS;
    const matched = TRAIN_1_COMBOBOX_OPTIONS.filter((opt) =>
      `${opt.label} ${opt.sublabel ?? ""}`.toLowerCase().includes(q),
    );
    return matched.length > 0 ? matched : TRAIN_1_COMBOBOX_OPTIONS;
  }, [corridorFilter]);

  const filteredTrain2Options = useMemo(() => {
    const q = corridorFilter.trim().toLowerCase();
    if (!q) return TRAIN_2_COMBOBOX_OPTIONS;
    const matched = TRAIN_2_COMBOBOX_OPTIONS.filter((opt) =>
      `${opt.label} ${opt.sublabel ?? ""}`.toLowerCase().includes(q),
    );
    return matched.length > 0 ? matched : TRAIN_2_COMBOBOX_OPTIONS;
  }, [corridorFilter]);

  const filteredStationOptions = useMemo(() => {
    const q = corridorFilter.trim().toLowerCase();
    if (!q) return STATION_COMBOBOX_OPTIONS;
    const matched = STATION_COMBOBOX_OPTIONS.filter((opt) =>
      `${opt.label} ${opt.sublabel ?? ""}`.toLowerCase().includes(q),
    );
    return matched.length > 0 ? matched : STATION_COMBOBOX_OPTIONS;
  }, [corridorFilter]);

  const handleTrain1Change = (value: string) => {
    setTrain1(value);
    setPresetTag(undefined);
    const match = TRAIN_1_OPTIONS.find((t) => t.number === value);
    if (match) setScheduledArrival(match.defaultTime);
    setErrors((prev) => ({ ...prev, train1: undefined }));
  };

  const handleTrain2Change = (value: string) => {
    setTrain2(value);
    setPresetTag(undefined);
    const match = TRAIN_2_OPTIONS.find((t) => t.number === value);
    if (match) setScheduledDeparture(match.defaultTime);
    setErrors((prev) => ({ ...prev, train2: undefined }));
  };

  const validate = (nextTrain1: string, nextTrain2: string, nextStation: string, nextDate: string) => {
    const nextErrors: FormErrors = {};
    if (!nextTrain1.trim()) nextErrors.train1 = "Select an inbound Train 1.";
    if (!nextTrain2.trim()) nextErrors.train2 = "Select an onward Train 2.";
    if (nextTrain1 && nextTrain2 && nextTrain1 === nextTrain2) {
      nextErrors.train2 = "Connecting train must differ from inbound Train 1.";
    }
    if (!nextStation.trim()) nextErrors.station = "Select an interchange station.";
    if (!nextDate.trim()) nextErrors.journeyDate = "Select a journey date.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate(train1, train2, station, journeyDate)) return;

    await onSubmitTrip({
      train_1: train1,
      train_2: train2,
      interchange_station: station,
      mobility_level: mobility,
      journey_date: journeyDate,
      scheduled_arrival: scheduledArrival,
      scheduled_departure: scheduledDeparture,
      ...(presetTag ? { preset: presetTag } : {}),
    });
  };

  const applyAndSubmitPreset = async (key: "SAFE_JOURNEY" | "FOG_DEGRADATION") => {
    const preset = DEMO_TRIP_PRESETS[key];
    setTrain1(preset.train_1);
    setTrain2(preset.train_2);
    setStation(preset.interchange_station);
    setScheduledArrival(preset.scheduled_arrival);
    setScheduledDeparture(preset.scheduled_departure);
    setMobility(preset.mobility_level);
    setPresetTag(key);
    setErrors({});

    await onSubmitTrip({
      train_1: preset.train_1,
      train_2: preset.train_2,
      interchange_station: preset.interchange_station,
      mobility_level: preset.mobility_level,
      journey_date: journeyDate,
      scheduled_arrival: preset.scheduled_arrival,
      scheduled_departure: preset.scheduled_departure,
      preset: key,
    });
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-bold tracking-[0.18em] text-accent uppercase">
            Multi-Leg Connection Setup
          </p>
          <h1 className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">
            Configure Your Rail Transfer
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Select your inbound and connecting trains, interchange hub, and passenger mobility profile. Kernelraise monitors live fog velocity and platform transfer buffers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isSubmitting}
            onClick={() => void applyAndSubmitPreset("SAFE_JOURNEY")}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>Safe Journey</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isSubmitting}
            onClick={() => void applyAndSubmitPreset("FOG_DEGRADATION")}
          >
            <CloudFog className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            <span>Fog Degradation</span>
          </Button>
        </div>
      </div>

      {!hasApiBaseUrl ? (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-[12px] border border-[#D97706]/45 bg-[#D97706]/12 px-4 py-3.5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 text-xs text-[#fcd34d] sm:items-center sm:text-[13px]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706] sm:mt-0" aria-hidden="true" />
            <span>
              Backend API endpoint is not set. Connect your AWS API Gateway URL before submitting a monitored trip.
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenConnectionSettings}>
            Configure API URL
          </Button>
        </div>
      ) : null}

      <Card className="border-2 border-foreground/60">
        <CardHeader className="border-b border-dashed border-border bg-secondary/70">
          <CardTitle className="font-mono text-sm tracking-[0.12em] uppercase">
            Journey Itinerary &amp; Transfer Parameters
          </CardTitle>
          <CardDescription>
            All connection risk calculations, fog penalties, and fallback inventories are evaluated by the Kernelraise backend.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-6">
            <BorderBeamSearch
              value={corridorFilter}
              onChange={setCorridorFilter}
              placeholder="Filter corridor, train number, or station (e.g. Shatabdi, CNB, 22436)..."
              shortcutHint="Filter"
              aria-label="Filter trains and interchange stations"
              disabled={isSubmitting}
            />

            <div className="grid gap-4 md:grid-cols-2">
              <Combobox
                id="train-1-select"
                label="Inbound Train (Train 1)"
                placeholder="Search inbound train..."
                searchPlaceholder="Type train number or route..."
                options={filteredTrain1Options}
                value={train1}
                onChange={handleTrain1Change}
                disabled={isSubmitting}
                error={errors.train1}
                icon={<TrainFront className="h-4 w-4" aria-hidden="true" />}
              />

              <Combobox
                id="train-2-select"
                label="Connecting Train (Train 2)"
                placeholder="Search connecting train..."
                searchPlaceholder="Type train number or route..."
                options={filteredTrain2Options}
                value={train2}
                onChange={handleTrain2Change}
                disabled={isSubmitting}
                error={errors.train2}
                icon={<TrainFront className="h-4 w-4" aria-hidden="true" />}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Combobox
                id="interchange-station-select"
                label="Interchange Station"
                placeholder="Search interchange hub..."
                searchPlaceholder="Station name or code..."
                options={filteredStationOptions}
                value={station}
                onChange={(val) => {
                  setStation(val);
                  setPresetTag(undefined);
                  setErrors((prev) => ({ ...prev, station: undefined }));
                }}
                disabled={isSubmitting}
                error={errors.station}
                icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="journey-date" className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
                  Journey Date
                </label>
                <div className="relative flex items-center">
                  <Calendar
                    className="pointer-events-none absolute left-3.5 h-4 w-4 text-accent"
                    aria-hidden="true"
                  />
                  <input
                    id="journey-date"
                    type="date"
                    value={journeyDate}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setJourneyDate(e.target.value);
                      setErrors((prev) => ({ ...prev, journeyDate: undefined }));
                    }}
                    className="min-h-11 w-full rounded-[10px] border border-input bg-secondary pr-3.5 pl-10 font-mono text-sm text-foreground tabular-telemetry focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                  />
                </div>
                {errors.journeyDate ? (
                  <p role="alert" className="text-xs text-destructive">
                    {errors.journeyDate}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="scheduled-arrival" className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    T1 Arrival
                  </label>
                  <div className="relative flex items-center">
                    <Clock
                      className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="scheduled-arrival"
                      type="time"
                      value={scheduledArrival}
                      disabled={isSubmitting}
                      onChange={(e) => setScheduledArrival(e.target.value)}
                      className="min-h-11 w-full rounded-[10px] border border-input bg-secondary pr-2.5 pl-8 font-mono text-sm text-foreground tabular-telemetry focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="scheduled-departure" className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
                    T2 Departure
                  </label>
                  <div className="relative flex items-center">
                    <Clock
                      className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="scheduled-departure"
                      type="time"
                      value={scheduledDeparture}
                      disabled={isSubmitting}
                      onChange={(e) => setScheduledDeparture(e.target.value)}
                      className="min-h-11 w-full rounded-[10px] border border-input bg-secondary pr-2.5 pl-8 font-mono text-sm text-foreground tabular-telemetry focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            </div>

            <MobilitySelector value={mobility} onChange={setMobility} disabled={isSubmitting} />

            {submitError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[10px] border border-destructive/50 bg-destructive/12 px-4 py-3 text-sm text-[#ffb3b6]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-foreground">Unable to start monitoring</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#ffb3b6]">{submitError}</p>
                </div>
              </div>
            ) : null}

            <div className="flex flex-col justify-between gap-4 border-t border-dashed border-border pt-5 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground tabular-telemetry">
                <span className="font-bold text-foreground">LEG:</span>
                <span>Train {train1 || "—"} ({scheduledArrival || "--:--"})</span>
                <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span className="font-bold text-primary">{station || "—"}</span>
                <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Train {train2 || "—"} ({scheduledDeparture || "--:--"})</span>
              </div>

              <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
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
        </CardContent>
      </Card>
    </div>
  );
}
