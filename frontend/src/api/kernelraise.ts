import { ApiHttpError, ApiTimeoutError, apiRequestWithMeta } from "@/api/client";
import {
  validateFallbackList,
  validateRiskAssessment,
  validateTripDashboardSnapshot,
  validateTripRecord,
} from "@/api/validators";
import type {
  CreateTripPayload,
  FallbackOption,
  LambdaMobility,
  LambdaTripPayload,
  MobilityLevel,
  RiskAssessment,
  SimulateDelayPayload,
  TripDashboardSnapshot,
  TripRecord,
} from "@/types/api";

const EVALUATE_PATH =
  (import.meta.env.VITE_API_EVALUATE_PATH as string | undefined)?.trim() || "/evaluate-trip";
const TRIPS_LIST_PATH =
  (import.meta.env.VITE_API_TRIPS_LIST_PATH as string | undefined)?.trim() || "/trips";
const STATIONS_LIST_PATH =
  (import.meta.env.VITE_API_STATIONS_LIST_PATH as string | undefined)?.trim() || "/stations";

const LEGACY_TRIPS_PATH = (import.meta.env.VITE_API_TRIPS_PATH as string | undefined)?.trim();
const LEGACY_RISK_PATH = (import.meta.env.VITE_API_RISK_PATH as string | undefined)?.trim();
const LEGACY_SIMULATE_PATH = (import.meta.env.VITE_API_SIMULATE_PATH as string | undefined)?.trim();
const LEGACY_RESET_PATH = (import.meta.env.VITE_API_RESET_PATH as string | undefined)?.trim();
const LEGACY_FALLBACKS_PATH =
  (import.meta.env.VITE_API_FALLBACKS_PATH as string | undefined)?.trim() ||
  "/trips/{trip_id}/fallbacks";

const MOBILITY_TO_LAMBDA: Record<MobilityLevel, LambdaMobility> = {
  SOLO: "standard",
  HEAVY_LUGGAGE: "luggage",
  ELDERLY_WHEELCHAIR: "wheelchair",
};

function parsePlatformInt(raw: number | string | undefined, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
    return Math.trunc(raw);
  }
  if (typeof raw === "string") {
    const digits = raw.replace(/\D+/g, "");
    if (digits) {
      const parsed = Number.parseInt(digits, 10);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  }
  return fallback;
}

function parseHourFromTime(timeStr: string, fallbackHour = 8): number {
  const match = timeStr.match(/(?:^|T)([01]\d|2[0-3]):[0-5]\d/);
  if (match && match[1]) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) return parsed;
  }
  const colonIdx = timeStr.indexOf(":");
  if (colonIdx > 0) {
    const parsed = Number.parseInt(timeStr.slice(0, colonIdx), 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) return parsed;
  }
  return fallbackHour;
}

/**
 * Maps any UI CreateTripPayload (SAFE_JOURNEY, FOG_DEGRADATION, or custom form)
 * into a deterministic Lambda `POST /evaluate-trip` payload containing all 12 `_REQUIRED_TRIP_KEYS`.
 */
export function buildLambdaTripPayload(payload: CreateTripPayload): LambdaTripPayload {
  const stationCode = (payload.stationCode ?? payload.interchange_station).trim();
  const train1No = payload.train_1.trim();
  const train2No = payload.train_2.trim();
  const tripId = payload.trip_id?.trim();
  if (!tripId || !stationCode || !train1No || !train2No) {
    throw new Error("Select an active backend trip before evaluating a connection.");
  }
  if (payload.fromPlatform === undefined || payload.toPlatform === undefined) {
    throw new Error("The selected backend trip is missing platform data.");
  }
  if (!Array.isArray(payload.recentSpeedsKmh) || typeof payload.inFogCorridor !== "boolean") {
    throw new Error("The selected backend trip is missing live telemetry.");
  }
  const fromPlatform = parsePlatformInt(payload.fromPlatform, -1);
  const toPlatform = parsePlatformInt(payload.toPlatform, -1);
  if (fromPlatform < 0 || toPlatform < 0) {
    throw new Error("The selected backend trip contains invalid platform data.");
  }

  const estimatedArrival =
    payload.estimatedArrival ?? payload.scheduled_arrival ?? "";
  const scheduledDeparture =
    payload.scheduledDeparture ?? payload.scheduled_departure ?? "";

  const mobility = payload.mobility ?? MOBILITY_TO_LAMBDA[payload.mobility_level] ?? "standard";
  const recentSpeedsKmh = payload.recentSpeedsKmh;
  const inFogCorridor = payload.inFogCorridor;

  const currentHourIst =
    typeof payload.currentHourIst === "number" && Number.isFinite(payload.currentHourIst)
      ? Math.min(23, Math.max(0, Math.trunc(payload.currentHourIst)))
      : parseHourFromTime(estimatedArrival, 8);

  return {
    tripId,
    train1No,
    train2No,
    stationCode,
    fromPlatform,
    toPlatform,
    estimatedArrival,
    scheduledDeparture,
    mobility,
    recentSpeedsKmh,
    inFogCorridor,
    currentHourIst,
    ...(payload.stationName ? { stationName: payload.stationName } : {}),
    ...(typeof payload.lat === "number" && Number.isFinite(payload.lat) ? { lat: payload.lat } : {}),
    ...(typeof payload.lon === "number" && Number.isFinite(payload.lon) ? { lon: payload.lon } : {}),
    ...(typeof payload.forceAlert === "boolean" ? { forceAlert: payload.forceAlert } : {}),
    ...(Array.isArray(payload.train1Route) ? { train1Route: payload.train1Route } : {}),
    ...(Array.isArray(payload.train2Route) ? { train2Route: payload.train2Route } : {}),
  };
}

export function buildFallbackTripRecord(
  payload: CreateTripPayload,
  lambdaPayload: LambdaTripPayload,
): TripRecord {
  return {
    trip_id: lambdaPayload.tripId,
    train_1: lambdaPayload.train1No,
    train_2: lambdaPayload.train2No,
    interchange_station: lambdaPayload.stationCode,
    mobility_level: payload.mobility_level,
    journey_date: payload.journey_date ?? null,
    train_1_name: null,
    train_2_name: null,
    scheduled_arrival: lambdaPayload.estimatedArrival,
    scheduled_departure: lambdaPayload.scheduledDeparture,
    platform_1: `PF ${lambdaPayload.fromPlatform}`,
    platform_2: `PF ${lambdaPayload.toPlatform}`,
    from_platform: lambdaPayload.fromPlatform,
    to_platform: lambdaPayload.toPlatform,
  };
}

function scenarioSpeeds(
  delay: SimulateDelayPayload["delay_minutes"],
  scenario: SimulateDelayPayload["scenario"],
): number[] {
  if (scenario === "CRITICAL_SCENARIO" || delay === 45) return [26, 20, 16];
  if (scenario === "HIGH_RISK" || delay === 25) return [40, 32, 27];
  if (scenario === "MILD_DEGRADATION" || delay === 10) return [48, 42, 38];
  return [62, 58, 55];
}

export interface SnapshotEvaluationResult {
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
  latencyMs: number;
  rawRequest: unknown;
  rawResponse: unknown;
}

/**
 * Registers/evaluates a monitored multi-leg trip via `POST /evaluate-trip`
 * (or legacy `VITE_API_TRIPS_PATH` if explicitly configured).
 */
export async function createMonitoredTrip(
  payload: CreateTripPayload,
  signal?: AbortSignal,
): Promise<TripDashboardSnapshot> {
  const lambdaPayload = buildLambdaTripPayload(payload);
  const fallbackTrip = buildFallbackTripRecord(payload, lambdaPayload);

  const path = LEGACY_TRIPS_PATH || EVALUATE_PATH;
  const requestBody = LEGACY_TRIPS_PATH ? payload : { ...payload, ...lambdaPayload };

  const meta = await apiRequestWithMeta<Record<string, unknown>>(path, {
    method: "POST",
    body: requestBody,
    signal,
  });

  const raw = meta.data;
  if (
    raw &&
    typeof raw === "object" &&
    ("status" in raw ||
      "risk" in raw ||
      "remaining_buffer_min" in raw ||
      "effectiveBufferMins" in raw)
  ) {
    const snapshot = validateTripDashboardSnapshot(raw, fallbackTrip);
    return {
      ...snapshot,
      lambdaPayload,
      latencyMs: meta.latencyMs,
      rawRequest: meta.rawRequest,
      rawResponse: meta.rawResponse,
    };
  }

  const trip = validateTripRecord(raw, fallbackTrip);
  const refreshed = await fetchDashboardSnapshot(lambdaPayload, signal);
  return {
    trip,
    risk: refreshed.risk,
    fallbacks: refreshed.fallbacks,
    lambdaPayload,
    latencyMs: refreshed.latencyMs,
    rawRequest: refreshed.rawRequest,
    rawResponse: refreshed.rawResponse,
  };
}

export async function fetchTripRisk(
  tripId: string,
  signal?: AbortSignal,
): Promise<RiskAssessment> {
  const path = (LEGACY_RISK_PATH || "/trips/{trip_id}/risk").replace(
    "{trip_id}",
    encodeURIComponent(tripId),
  );
  const meta = await apiRequestWithMeta<unknown>(path, {
    method: "GET",
    signal,
  });
  return validateRiskAssessment(meta.data);
}

export async function fetchFallbackOptions(
  tripId: string,
  signal?: AbortSignal,
): Promise<FallbackOption[]> {
  const path = LEGACY_FALLBACKS_PATH.replace("{trip_id}", encodeURIComponent(tripId));
  const meta = await apiRequestWithMeta<unknown>(path, {
    method: "GET",
    signal,
  });
  return validateFallbackList(meta.data);
}

export async function fetchDashboardSnapshot(
  tripOrPayload: string | LambdaTripPayload,
  signal?: AbortSignal,
): Promise<SnapshotEvaluationResult> {
  if (LEGACY_RISK_PATH) {
    const tripId = typeof tripOrPayload === "string" ? tripOrPayload : tripOrPayload.tripId;
    const path = LEGACY_RISK_PATH.replace("{trip_id}", encodeURIComponent(tripId));
    const meta = await apiRequestWithMeta<unknown>(path, {
      method: "GET",
      signal,
    });
    const risk = validateRiskAssessment(meta.data);
    if (risk.status === "CRITICAL") {
      const fallbacks =
        risk.fallbacks !== null && risk.fallbacks !== undefined
          ? risk.fallbacks
          : await fetchFallbackOptions(tripId, signal);
      return {
        risk,
        fallbacks,
        latencyMs: meta.latencyMs,
        rawRequest: meta.rawRequest,
        rawResponse: meta.rawResponse,
      };
    }
    return {
      risk,
      fallbacks: [],
      latencyMs: meta.latencyMs,
      rawRequest: meta.rawRequest,
      rawResponse: meta.rawResponse,
    };
  }

  const body =
    typeof tripOrPayload === "string" ? { tripId: tripOrPayload } : tripOrPayload;

  const meta = await apiRequestWithMeta<unknown>(EVALUATE_PATH, {
    method: "POST",
    body,
    signal,
  });

  const risk = validateRiskAssessment(meta.data);
  const fallbacks = risk.status === "CRITICAL" ? (risk.fallbacks ?? []) : [];

  return {
    risk,
    fallbacks,
    latencyMs: meta.latencyMs,
    rawRequest: meta.rawRequest,
    rawResponse: meta.rawResponse,
  };
}

/**
 * Invokes immediate backend recalculation via `POST /evaluate-trip`
 * (or legacy `VITE_API_SIMULATE_PATH` if explicitly configured).
 */
export async function simulateFogDelay(
  payload: SimulateDelayPayload,
  signal?: AbortSignal,
  baseLambdaPayload?: LambdaTripPayload | null,
): Promise<SnapshotEvaluationResult> {
  if (LEGACY_SIMULATE_PATH) {
    const path = LEGACY_SIMULATE_PATH.replace("{trip_id}", encodeURIComponent(payload.trip_id));
    const meta = await apiRequestWithMeta<unknown>(path, {
      method: "POST",
      body: {
        delay_minutes: payload.delay_minutes,
        scenario: payload.scenario,
      },
      signal,
    });
    const risk = validateRiskAssessment(meta.data);
    const fallbacks =
      risk.status === "CRITICAL"
        ? (risk.fallbacks ?? (await fetchFallbackOptions(payload.trip_id, signal)))
        : [];
    return {
      risk,
      fallbacks,
      latencyMs: meta.latencyMs,
      rawRequest: meta.rawRequest,
      rawResponse: meta.rawResponse,
    };
  }

  const requestBody: Record<string, unknown> = {
    ...(baseLambdaPayload ?? {}),
    source: "demo",
    tripId: payload.trip_id,
    recentSpeedsKmh:
      payload.recentSpeedsKmh ?? scenarioSpeeds(payload.delay_minutes, payload.scenario),
    ...(payload.estimatedArrival ? { estimatedArrival: payload.estimatedArrival } : {}),
    ...(payload.scheduledDeparture ? { scheduledDeparture: payload.scheduledDeparture } : {}),
    ...(typeof payload.inFogCorridor === "boolean"
      ? { inFogCorridor: payload.inFogCorridor }
      : {}),
    ...(typeof payload.currentHourIst === "number"
      ? { currentHourIst: payload.currentHourIst }
      : {}),
    ...(typeof payload.forceAlert === "boolean" ? { forceAlert: payload.forceAlert } : {}),
  };

  const meta = await apiRequestWithMeta<unknown>(EVALUATE_PATH, {
    method: "POST",
    body: requestBody,
    signal,
  });

  const parsedRisk = validateRiskAssessment(meta.data);
  const risk: RiskAssessment = {
    ...parsedRisk,
    is_simulated: parsedRisk.is_simulated || payload.delay_minutes > 0 || payload.scenario !== "NORMAL",
    simulated_delay_min: parsedRisk.simulated_delay_min ?? payload.delay_minutes,
  };
  const fallbacks = risk.status === "CRITICAL" ? (risk.fallbacks ?? []) : [];

  return {
    risk,
    fallbacks,
    latencyMs: meta.latencyMs,
    rawRequest: meta.rawRequest,
    rawResponse: meta.rawResponse,
  };
}

/**
 * Restores baseline evaluation by re-invoking `POST /evaluate-trip` with `initialTripPayload`
 * (or legacy `VITE_API_RESET_PATH` if explicitly configured).
 */
export async function resetDemoScenario(
  tripOrPayload: string | LambdaTripPayload,
  signal?: AbortSignal,
): Promise<SnapshotEvaluationResult> {
  if (LEGACY_RESET_PATH) {
    const tripId = typeof tripOrPayload === "string" ? tripOrPayload : tripOrPayload.tripId;
    const path = LEGACY_RESET_PATH.replace("{trip_id}", encodeURIComponent(tripId));
    const meta = await apiRequestWithMeta<unknown>(path, {
      method: "POST",
      body: { trip_id: tripId },
      signal,
    });
    const risk = validateRiskAssessment(meta.data);
    const fallbacks =
      risk.status === "CRITICAL"
        ? (risk.fallbacks ?? (await fetchFallbackOptions(tripId, signal)))
        : [];
    return {
      risk,
      fallbacks,
      latencyMs: meta.latencyMs,
      rawRequest: meta.rawRequest,
      rawResponse: meta.rawResponse,
    };
  }

  const body =
    typeof tripOrPayload === "string" ? { tripId: tripOrPayload } : tripOrPayload;

  const meta = await apiRequestWithMeta<unknown>(EVALUATE_PATH, {
    method: "POST",
    body,
    signal,
  });

  const parsedRisk = validateRiskAssessment(meta.data);
  const risk: RiskAssessment = {
    ...parsedRisk,
    is_simulated: false,
    simulated_delay_min: null,
  };
  const fallbacks = risk.status === "CRITICAL" ? (risk.fallbacks ?? []) : [];

  return {
    risk,
    fallbacks,
    latencyMs: meta.latencyMs,
    rawRequest: meta.rawRequest,
    rawResponse: meta.rawResponse,
  };
}


export interface BackendTripSummary {
  tripId: string;
  train1No: string;
  train2No: string;
  stationCode: string;
  fromPlatform?: number;
  toPlatform?: number;
  estimatedArrival?: string;
  scheduledDeparture?: string;
  mobility?: string;
  recentSpeedsKmh?: number[];
  inFogCorridor?: boolean;
  currentHourIst?: number;
  status?: "SAFE" | "AT_RISK" | "CRITICAL";
  riskScore?: number;
  effectiveBufferMins?: number;
  fallback?: { trainNo: string; name?: string; departure?: string; platform?: number } | null;
  updatedAt?: string;
}

export interface BackendStationSummary {
  stationCode: string;
  stationName: string;
  lat?: number;
  lon?: number;
  transferMatrix?: Record<string, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBackendTripSummary(value: unknown): value is BackendTripSummary {
  return (
    isRecord(value) &&
    typeof value.tripId === "string" &&
    typeof value.train1No === "string" &&
    typeof value.train2No === "string" &&
    typeof value.stationCode === "string"
  );
}

function isBackendStationSummary(value: unknown): value is BackendStationSummary {
  if (!isRecord(value) || typeof value.stationCode !== "string") return false;
  if (typeof value.stationName === "string") return true;
  if (typeof value.name === "string") {
    value.stationName = value.name;
    return true;
  }
  return false;
}

function parseCatalogList<T>(
  data: unknown,
  key: string,
  isItem: (item: unknown) => item is T,
  endpoint: string,
): T[] {
  const items = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data[key])
      ? data[key]
      : null;
  if (!items || !items.every(isItem)) {
    throw new TypeError(`${endpoint} returned an invalid catalog response.`);
  }
  return items;
}

export interface BackendTripsCatalogResponse {
  trips: BackendTripSummary[];
  secretsLoaded: boolean | null;
  secretsSource: string | null;
}

export interface BackendStationsCatalogResponse {
  stations: BackendStationSummary[];
  secretsLoaded: boolean | null;
  secretsSource: string | null;
}

function parseCatalogSecretsMeta(data: unknown): {
  secretsLoaded: boolean | null;
  secretsSource: string | null;
} {
  if (!isRecord(data)) {
    return { secretsLoaded: null, secretsSource: null };
  }
  const secretsLoaded = typeof data.secretsLoaded === "boolean" ? data.secretsLoaded : null;
  const secretsSource =
    typeof data.secretsSource === "string" && data.secretsSource.trim().length > 0
      ? data.secretsSource.trim()
      : null;
  return { secretsLoaded, secretsSource };
}

export async function fetchTripsCatalog(
  signal?: AbortSignal,
): Promise<BackendTripsCatalogResponse> {
  const meta = await apiRequestWithMeta<unknown>(TRIPS_LIST_PATH, { method: "GET", signal });
  const trips = parseCatalogList(meta.data, "trips", isBackendTripSummary, TRIPS_LIST_PATH);
  return {
    trips,
    ...parseCatalogSecretsMeta(meta.data),
  };
}

export async function fetchStationsCatalog(
  signal?: AbortSignal,
): Promise<BackendStationsCatalogResponse> {
  const meta = await apiRequestWithMeta<unknown>(STATIONS_LIST_PATH, { method: "GET", signal });
  const stations = parseCatalogList(
    meta.data,
    "stations",
    isBackendStationSummary,
    STATIONS_LIST_PATH,
  );
  return {
    stations,
    ...parseCatalogSecretsMeta(meta.data),
  };
}

export async function fetchTripsList(signal?: AbortSignal): Promise<BackendTripSummary[]> {
  const catalog = await fetchTripsCatalog(signal);
  return catalog.trips;
}

export async function fetchStationsList(signal?: AbortSignal): Promise<BackendStationSummary[]> {
  const catalog = await fetchStationsCatalog(signal);
  return catalog.stations;
}

export interface LiveTrainLookupResponse {
  trainNo: string;
  rail: {
    available: boolean;
    source: string;
    estimatedArrival?: string;
    fromPlatform?: number;
    currentStation?: string;
    delayMins?: number;
    recentSpeedsKmh?: number[];
  };
  weather: {
    available: boolean;
    source: string;
    inFogCorridor?: boolean;
    visibilityMeters?: number;
    temperatureC?: number;
  } | null;
}

export interface ResolveJourneyRequest {
  train1Query: string;
  train2Query: string;
  journeyDate: string;
  mobility: MobilityLevel;
}

export interface RouteStop {
  code: string;
  name: string;
  lat: number;
  lng: number;
  arrival?: string | null;
  departure?: string | null;
  seq?: number;
  distanceKm?: number | null;
}

export interface ResolveJourneySuccess {
  train1Name?: string;
  train2Name?: string;
  stationCode: string;
  stationName: string;
  interchangeCode?: string;
  transferType?: "same-station" | "cross-terminal";
  fromStationCode?: string;
  fromStationName?: string;
  toStationCode?: string;
  toStationName?: string;
  transferDistanceKm?: number;
  estimatedTransferMins?: number | null;
  transferDate?: string;
  lat: number | null;
  lon: number | null;
  fromPlatform: number;
  toPlatform: number;
  estimatedArrival: string;
  scheduledDeparture: string;
  recentSpeedsKmh: number[];
  mobility: string;
  journeyDate: string;
  inFogCorridor: boolean;
  visibilityMeters: number | null;
  temperatureC: number | null;
  weatherSource: string;
  railSource: string;
  assistantMessage: string;
  train1Route?: RouteStop[];
  train2Route?: RouteStop[];
  secretsLoaded?: boolean;
  secretsSource?: string;
}

export type ResolveJourneyResult =
  | { ok: true; data: ResolveJourneySuccess; latencyMs: number | null }
  | { ok: false; errorCode: string; message: string; latencyMs: number | null };

export async function resolveJourney(
  payload: ResolveJourneyRequest,
  signal?: AbortSignal,
): Promise<ResolveJourneyResult> {
  try {
    const meta = await apiRequestWithMeta<unknown>("/resolve-journey", {
      method: "POST",
      timeoutMs: 25_000,
      body: {
        train1Query: payload.train1Query.trim(),
        train2Query: payload.train2Query.trim(),
        journeyDate: payload.journeyDate,
        mobility: MOBILITY_TO_LAMBDA[payload.mobility] ?? "standard",
      },
      signal,
    });
    if (!isRecord(meta.data) || typeof meta.data.stationCode !== "string") {
      if (import.meta.env.DEV) {
        console.error("[resolveJourney] Invalid 200 payload:", meta.data);
      }
      return {
        ok: false,
        errorCode: "INVALID_RESPONSE",
        message:
          "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
        latencyMs: meta.latencyMs,
      };
    }
    return {
      ok: true,
      data: meta.data as unknown as ResolveJourneySuccess,
      latencyMs: meta.latencyMs,
    };
  } catch (err: unknown) {
    if (
      err === "superseded" ||
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      throw err instanceof Error ? err : new DOMException(String(err), "AbortError");
    }
    if (err instanceof ApiTimeoutError) {
      if (import.meta.env.DEV) {
        console.error("[resolveJourney] Request timed out:", err.message);
      }
      return {
        ok: false,
        errorCode: "REQUEST_TIMEOUT",
        message:
          "Live railway status is taking longer than expected. Please try again in a moment—I'm keeping your trip details ready.",
        latencyMs: null,
      };
    }
    if (err instanceof ApiHttpError && err.body) {
      try {
        const parsed = JSON.parse(err.body) as unknown;
        if (isRecord(parsed)) {
          const errorCode =
            typeof parsed.errorCode === "string" ? parsed.errorCode : `HTTP_${err.status}`;
          const message =
            typeof parsed.message === "string"
              ? parsed.message
              : "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.";
          return {
            ok: false,
            errorCode,
            message,
            latencyMs: null,
          };
        }
      } catch {
        // Fall through to structured error below.
      }
    }
    if (import.meta.env.DEV) {
      console.error("[resolveJourney] Unexpected error:", err);
    }
    return {
      ok: false,
      errorCode: err instanceof ApiHttpError ? `HTTP_${err.status}` : "RAIL_API_UNAVAILABLE",
      message:
        "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
      latencyMs: null,
    };
  }
}
