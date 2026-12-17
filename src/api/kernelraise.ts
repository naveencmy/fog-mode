import { apiRequest } from "@/api/client";
import {
  validateFallbackList,
  validateRiskAssessment,
  validateTripDashboardSnapshot,
  validateTripRecord,
} from "@/api/validators";
import type {
  CreateTripPayload,
  FallbackOption,
  RiskAssessment,
  SimulateDelayPayload,
  TripDashboardSnapshot,
} from "@/types/api";

const PATHS = {
  trips: (import.meta.env.VITE_API_TRIPS_PATH as string | undefined) || "/trips",
  risk: (tripId: string) =>
    ((import.meta.env.VITE_API_RISK_PATH as string | undefined) || "/trips/{trip_id}/risk").replace(
      "{trip_id}",
      encodeURIComponent(tripId),
    ),
  simulate: (tripId: string) =>
    (
      (import.meta.env.VITE_API_SIMULATE_PATH as string | undefined) || "/trips/{trip_id}/simulate"
    ).replace("{trip_id}", encodeURIComponent(tripId)),
  reset: (tripId: string) =>
    ((import.meta.env.VITE_API_RESET_PATH as string | undefined) || "/trips/{trip_id}/reset").replace(
      "{trip_id}",
      encodeURIComponent(tripId),
    ),
  fallbacks: (tripId: string) =>
    (
      (import.meta.env.VITE_API_FALLBACKS_PATH as string | undefined) ||
      "/trips/{trip_id}/fallbacks"
    ).replace("{trip_id}", encodeURIComponent(tripId)),
};

/**
 * Registers a monitored multi-leg trip and returns the initial validated snapshot.
 * If the backend returns only the trip object, immediately fetches `/risk` once.
 */
export async function createMonitoredTrip(
  payload: CreateTripPayload,
  signal?: AbortSignal,
): Promise<TripDashboardSnapshot> {
  const raw = await apiRequest<Record<string, unknown>>(PATHS.trips, {
    method: "POST",
    body: payload,
    signal,
  });

  if (
    raw &&
    typeof raw === "object" &&
    ("status" in raw || "risk" in raw || "remaining_buffer_min" in raw)
  ) {
    return validateTripDashboardSnapshot(raw);
  }

  const trip = validateTripRecord(raw);
  const risk = await fetchTripRisk(trip.trip_id, signal);
  const fallbacks =
    risk.status === "CRITICAL"
      ? (risk.fallbacks ?? (await fetchFallbackOptions(trip.trip_id, signal)))
      : [];

  return { trip, risk, fallbacks };
}

export async function fetchTripRisk(
  tripId: string,
  signal?: AbortSignal,
): Promise<RiskAssessment> {
  const raw = await apiRequest<unknown>(PATHS.risk(tripId), {
    method: "GET",
    signal,
  });
  return validateRiskAssessment(raw);
}

export async function fetchFallbackOptions(
  tripId: string,
  signal?: AbortSignal,
): Promise<FallbackOption[]> {
  const raw = await apiRequest<unknown>(PATHS.fallbacks(tripId), {
    method: "GET",
    signal,
  });
  return validateFallbackList(raw);
}

export async function fetchDashboardSnapshot(
  tripId: string,
  signal?: AbortSignal,
): Promise<{ risk: RiskAssessment; fallbacks: FallbackOption[] }> {
  const risk = await fetchTripRisk(tripId, signal);

  if (risk.status === "CRITICAL") {
    const fallbacks =
      risk.fallbacks !== null && risk.fallbacks !== undefined
        ? risk.fallbacks
        : await fetchFallbackOptions(tripId, signal);
    return { risk, fallbacks };
  }

  return { risk, fallbacks: [] };
}

/**
 * Invokes the backend immediate recalculation endpoint for an absolute delay scenario.
 */
export async function simulateFogDelay(
  payload: SimulateDelayPayload,
  signal?: AbortSignal,
): Promise<{ risk: RiskAssessment; fallbacks: FallbackOption[] }> {
  const raw = await apiRequest<unknown>(PATHS.simulate(payload.trip_id), {
    method: "POST",
    body: {
      delay_minutes: payload.delay_minutes,
      scenario: payload.scenario,
    },
    signal,
  });

  const risk = validateRiskAssessment(raw);
  if (risk.status === "CRITICAL") {
    const fallbacks =
      risk.fallbacks !== null && risk.fallbacks !== undefined
        ? risk.fallbacks
        : await fetchFallbackOptions(payload.trip_id, signal);
    return { risk, fallbacks };
  }

  return { risk, fallbacks: [] };
}

export async function resetDemoScenario(
  tripId: string,
  signal?: AbortSignal,
): Promise<{ risk: RiskAssessment; fallbacks: FallbackOption[] }> {
  const raw = await apiRequest<unknown>(PATHS.reset(tripId), {
    method: "POST",
    body: { trip_id: tripId },
    signal,
  });

  const risk = validateRiskAssessment(raw);
  if (risk.status === "CRITICAL") {
    const fallbacks =
      risk.fallbacks !== null && risk.fallbacks !== undefined
        ? risk.fallbacks
        : await fetchFallbackOptions(tripId, signal);
    return { risk, fallbacks };
  }

  return { risk, fallbacks: [] };
}
