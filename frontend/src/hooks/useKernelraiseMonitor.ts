import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildLambdaTripPayload,
  createMonitoredTrip,
  fetchDashboardSnapshot,
  fetchStationsCatalog,
  fetchTripsCatalog,
  resetDemoScenario,
  simulateFogDelay,
  type BackendStationSummary,
  type BackendTripSummary,
} from "@/api/kernelraise";
import { normalizeMobilityLevel } from "@/api/validators";
import type { SavedJourneyRecord } from "@/components/radar/MonitoredJourneysHub";
import type {
  CreateTripPayload,
  FallbackOption,
  LambdaTripPayload,
  RawApiSnapshot,
  RiskAssessment,
  SimulateDelayPayload,
  TripRecord,
} from "@/types/api";

const POLL_INTERVAL_MS = 30_000;
const SAVED_JOURNEYS_STORAGE_KEY = "kernelraise_saved_journeys_v1";

function loadSavedJourneysFromStorage(): SavedJourneyRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_JOURNEYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedJourneyRecord =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedJourneyRecord).tripId === "string" &&
        typeof (item as SavedJourneyRecord).train1No === "string" &&
        typeof (item as SavedJourneyRecord).train2No === "string" &&
        typeof (item as SavedJourneyRecord).stationCode === "string",
    );
  } catch {
    return [];
  }
}

function persistSavedJourneysToStorage(items: SavedJourneyRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_JOURNEYS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota or storage restriction errors.
  }
}

function mergeJourneysById(
  existing: SavedJourneyRecord[],
  incoming: SavedJourneyRecord[],
): SavedJourneyRecord[] {
  const byId = new Map<string, SavedJourneyRecord>();
  for (const item of existing) {
    byId.set(item.tripId, item);
  }
  for (const item of incoming) {
    const prev = byId.get(item.tripId);
    byId.set(item.tripId, prev ? { ...prev, ...item } : item);
  }
  return Array.from(byId.values());
}

export interface MonitorState {
  trip: TripRecord | null;
  risk: RiskAssessment | null;
  fallbacks: FallbackOption[];
  trips: BackendTripSummary[];
  savedJourneys: SavedJourneyRecord[];
  recheckingId: string | null;
  stations: BackendStationSummary[];
  secretsLoaded: boolean | null;
  isLoadingCatalog: boolean;
  catalogError: string | null;
  initialTripPayload: LambdaTripPayload | null;
  lastLatencyMs: number | null;
  lastRawSnapshot: RawApiSnapshot | null;
  previousRawSnapshot: RawApiSnapshot | null;
  isSubmittingTrip: boolean;
  isLoadingRisk: boolean;
  isRefreshing: boolean;
  isStale: boolean;
  submitError: string | null;
  radarError: string | null;
}

function isAbortError(err: unknown): boolean {
  return (
    err === "superseded" ||
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function toMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "Unexpected backend communication failure.";
}

function createRawSnapshot(request: unknown, response: unknown): RawApiSnapshot | null {
  if (request === undefined && response === undefined) return null;
  return {
    request: request ?? null,
    response: response ?? null,
    timestamp: new Date().toISOString(),
  };
}

export function useKernelraiseMonitor(autoPollEnabled: boolean) {
  const [state, setState] = useState<MonitorState>({
    trip: null,
    risk: null,
    fallbacks: [],
    trips: [],
    savedJourneys: loadSavedJourneysFromStorage(),
    recheckingId: null,
    stations: [],
    secretsLoaded: null,
    isLoadingCatalog: false,
    catalogError: null,
    initialTripPayload: null,
    lastLatencyMs: null,
    lastRawSnapshot: null,
    previousRawSnapshot: null,
    isSubmittingTrip: false,
    isLoadingRisk: false,
    isRefreshing: false,
    isStale: false,
    submitError: null,
    radarError: null,
  });

  const seqRef = useRef(0);
  const activeTripIdRef = useRef<string | null>(null);
  const initialTripPayloadRef = useRef<LambdaTripPayload | null>(null);
  const activeLambdaPayloadRef = useRef<LambdaTripPayload | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const refreshInFlightRef = useRef(false);

  const cancelPending = useCallback(() => {
    abortControllerRef.current?.abort("superseded");
    abortControllerRef.current = null;
    refreshInFlightRef.current = false;
  }, []);

  useEffect(() => () => cancelPending(), [cancelPending]);

  const submitTrip = useCallback(
    async (payload: CreateTripPayload): Promise<boolean> => {
      cancelPending();
      const seq = ++seqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setState((prev) => ({
        ...prev,
        isSubmittingTrip: true,
        submitError: null,
      }));

      try {
        const snapshot = await createMonitoredTrip(payload, controller.signal);
        if (seq !== seqRef.current) return false;

        const baselinePayload =
          snapshot.lambdaPayload ??
          buildLambdaTripPayload({
            ...payload,
            trip_id: snapshot.trip.trip_id,
          });

        activeTripIdRef.current = snapshot.trip.trip_id;
        initialTripPayloadRef.current = baselinePayload;
        activeLambdaPayloadRef.current = baselinePayload;

        const nextRaw = createRawSnapshot(snapshot.rawRequest, snapshot.rawResponse);
        const savedRecord: SavedJourneyRecord = {
          tripId: snapshot.trip.trip_id,
          train1No: snapshot.trip.train_1,
          train2No: snapshot.trip.train_2,
          stationCode: snapshot.trip.interchange_station,
          fromPlatform: snapshot.trip.from_platform ?? payload.fromPlatform,
          toPlatform: snapshot.trip.to_platform ?? payload.toPlatform,
          estimatedArrival:
            snapshot.trip.scheduled_arrival ?? payload.estimatedArrival ?? payload.scheduled_arrival,
          scheduledDeparture:
            snapshot.trip.scheduled_departure ??
            payload.scheduledDeparture ??
            payload.scheduled_departure,
          mobility: baselinePayload.mobility,
          recentSpeedsKmh: baselinePayload.recentSpeedsKmh,
          inFogCorridor: baselinePayload.inFogCorridor,
          currentHourIst: baselinePayload.currentHourIst,
          status: snapshot.risk.status,
          effectiveBufferMins: snapshot.risk.remaining_buffer_min,
          journeyDate: payload.journey_date ?? snapshot.trip.journey_date ?? undefined,
          updatedAt: snapshot.risk.last_updated_at || new Date().toISOString(),
          isStale: false,
        };

        setState((prev) => {
          const nextSaved = mergeJourneysById(prev.savedJourneys, [savedRecord]);
          persistSavedJourneysToStorage(nextSaved);
          return {
            ...prev,
            trip: snapshot.trip,
            risk: snapshot.risk,
            fallbacks: snapshot.fallbacks,
            savedJourneys: nextSaved,
            initialTripPayload: baselinePayload,
            lastLatencyMs: snapshot.latencyMs ?? null,
            lastRawSnapshot: nextRaw,
            previousRawSnapshot: null,
            isSubmittingTrip: false,
            isLoadingRisk: false,
            isRefreshing: false,
            isStale: false,
            submitError: null,
            radarError: null,
          };
        });
        return true;
      } catch (err) {
        if (isAbortError(err) || seq !== seqRef.current) return false;
        setState((prev) => ({
          ...prev,
          isSubmittingTrip: false,
          submitError: toMessage(err),
        }));
        return false;
      }
    },
    [cancelPending],
  );

  const refreshRisk = useCallback(async () => {
    const tripId = activeTripIdRef.current;
    if (!tripId || refreshInFlightRef.current) return;

    refreshInFlightRef.current = true;
    const seq = ++seqRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setState((prev) => ({
      ...prev,
      isLoadingRisk: prev.risk === null,
      isRefreshing: true,
      radarError: null,
    }));

    try {
      const targetPayload = activeLambdaPayloadRef.current ?? initialTripPayloadRef.current ?? tripId;
      const snapshot = await fetchDashboardSnapshot(targetPayload, controller.signal);
      if (seq !== seqRef.current || activeTripIdRef.current !== tripId) return;

      const nextRaw = createRawSnapshot(snapshot.rawRequest, snapshot.rawResponse);

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
        lastLatencyMs: snapshot.latencyMs,
        previousRawSnapshot: nextRaw ? prev.lastRawSnapshot : prev.previousRawSnapshot,
        lastRawSnapshot: nextRaw ?? prev.lastRawSnapshot,
        isLoadingRisk: false,
        isRefreshing: false,
        isStale: false,
        radarError: null,
      }));
    } catch (err) {
      if (isAbortError(err) || seq !== seqRef.current) return;
      setState((prev) => ({
        ...prev,
        isLoadingRisk: false,
        isRefreshing: false,
        isStale: prev.risk !== null,
        radarError: toMessage(err),
      }));
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  const applySimulation = useCallback(
    async (payload: SimulateDelayPayload): Promise<void> => {
      cancelPending();
      const seq = ++seqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const basePayload = initialTripPayloadRef.current;
      const snapshot = await simulateFogDelay(payload, controller.signal, basePayload);
      if (seq !== seqRef.current || activeTripIdRef.current !== payload.trip_id) return;

      if (basePayload) {
        activeLambdaPayloadRef.current = {
          ...basePayload,
          tripId: payload.trip_id,
          ...(payload.recentSpeedsKmh ? { recentSpeedsKmh: payload.recentSpeedsKmh } : {}),
          ...(payload.estimatedArrival ? { estimatedArrival: payload.estimatedArrival } : {}),
          ...(payload.scheduledDeparture ? { scheduledDeparture: payload.scheduledDeparture } : {}),
          ...(typeof payload.inFogCorridor === "boolean"
            ? { inFogCorridor: payload.inFogCorridor }
            : {}),
          ...(typeof payload.currentHourIst === "number"
            ? { currentHourIst: payload.currentHourIst }
            : {}),
        };
      }

      const nextRaw = createRawSnapshot(snapshot.rawRequest, snapshot.rawResponse);

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
        lastLatencyMs: snapshot.latencyMs,
        previousRawSnapshot: nextRaw ? prev.lastRawSnapshot : prev.previousRawSnapshot,
        lastRawSnapshot: nextRaw ?? prev.lastRawSnapshot,
        isStale: false,
        radarError: null,
      }));
    },
    [cancelPending],
  );

  const resetScenario = useCallback(
    async (tripId: string): Promise<void> => {
      cancelPending();
      const seq = ++seqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const baselinePayload = initialTripPayloadRef.current;
      const target =
        baselinePayload && baselinePayload.tripId === tripId ? baselinePayload : tripId;

      const snapshot = await resetDemoScenario(target, controller.signal);
      if (seq !== seqRef.current || activeTripIdRef.current !== tripId) return;

      activeLambdaPayloadRef.current = baselinePayload;
      const nextRaw = createRawSnapshot(snapshot.rawRequest, snapshot.rawResponse);

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
        lastLatencyMs: snapshot.latencyMs,
        previousRawSnapshot: nextRaw ? prev.lastRawSnapshot : prev.previousRawSnapshot,
        lastRawSnapshot: nextRaw ?? prev.lastRawSnapshot,
        isStale: false,
        radarError: null,
      }));
    },
    [cancelPending],
  );

  useEffect(() => {
    if (!autoPollEnabled || !state.trip?.trip_id) return;
    const timer = window.setInterval(() => {
      void refreshRisk();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoPollEnabled, state.trip?.trip_id, refreshRisk]);

  const refreshCatalog = useCallback(async (signal?: AbortSignal) => {
    setState((prev) => ({ ...prev, isLoadingCatalog: true, catalogError: null }));
    try {
      const [tripsRes, stationsRes] = await Promise.all([
        fetchTripsCatalog(signal),
        fetchStationsCatalog(signal),
      ]);
      setState((prev) => {
        const syncedFromBackend: SavedJourneyRecord[] = tripsRes.trips.map((t) => ({
          ...t,
          updatedAt: new Date().toISOString(),
          isStale: false,
        }));
        const nextSaved = mergeJourneysById(prev.savedJourneys, syncedFromBackend);
        persistSavedJourneysToStorage(nextSaved);
        return {
          ...prev,
          trips: tripsRes.trips,
          savedJourneys: nextSaved,
          stations: stationsRes.stations,
          secretsLoaded: tripsRes.secretsLoaded ?? stationsRes.secretsLoaded ?? null,
          isLoadingCatalog: false,
          catalogError: null,
        };
      });
    } catch (err) {
      if (isAbortError(err)) {
        setState((prev) => ({ ...prev, isLoadingCatalog: false }));
        return;
      }
      setState((prev) => ({
        ...prev,
        isLoadingCatalog: false,
        catalogError: toMessage(err),
      }));
    }
  }, []);

  const selectTripById = useCallback(
    async (tripSummary: BackendTripSummary): Promise<void> => {
      cancelPending();
      const seq = ++seqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const normalizedMobility = normalizeMobilityLevel(tripSummary.mobility);
      const hasAllLambdaKeys =
        Boolean(tripSummary.tripId?.trim()) &&
        Boolean(tripSummary.train1No?.trim()) &&
        Boolean(tripSummary.train2No?.trim()) &&
        Boolean(tripSummary.stationCode?.trim()) &&
        typeof tripSummary.fromPlatform === "number" &&
        Number.isFinite(tripSummary.fromPlatform) &&
        typeof tripSummary.toPlatform === "number" &&
        Number.isFinite(tripSummary.toPlatform) &&
        typeof tripSummary.estimatedArrival === "string" &&
        tripSummary.estimatedArrival.trim().length > 0 &&
        typeof tripSummary.scheduledDeparture === "string" &&
        tripSummary.scheduledDeparture.trim().length > 0 &&
        typeof tripSummary.mobility === "string" &&
        tripSummary.mobility.trim().length > 0 &&
        Array.isArray(tripSummary.recentSpeedsKmh) &&
        typeof tripSummary.inFogCorridor === "boolean" &&
        typeof tripSummary.currentHourIst === "number" &&
        Number.isFinite(tripSummary.currentHourIst);

      const nextLambdaPayload = hasAllLambdaKeys
        ? buildLambdaTripPayload({
            trip_id: tripSummary.tripId,
            train_1: tripSummary.train1No,
            train_2: tripSummary.train2No,
            interchange_station: tripSummary.stationCode,
            mobility_level: normalizedMobility,
            fromPlatform: tripSummary.fromPlatform,
            toPlatform: tripSummary.toPlatform,
            estimatedArrival: tripSummary.estimatedArrival,
            scheduledDeparture: tripSummary.scheduledDeparture,
            recentSpeedsKmh: tripSummary.recentSpeedsKmh,
            inFogCorridor: tripSummary.inFogCorridor,
            currentHourIst: tripSummary.currentHourIst,
          })
        : null;

      setState((prev) => ({
        ...prev,
        isLoadingRisk: true,
        radarError: null,
      }));

      try {
        const snapshot = await fetchDashboardSnapshot(
          nextLambdaPayload ?? tripSummary.tripId,
          controller.signal,
        );
        if (seq !== seqRef.current) return;
        activeTripIdRef.current = tripSummary.tripId;
        initialTripPayloadRef.current = nextLambdaPayload;
        activeLambdaPayloadRef.current = nextLambdaPayload;
        const nextRaw = createRawSnapshot(snapshot.rawRequest, snapshot.rawResponse);
        setState((prev) => ({
          ...prev,
          trip: {
            trip_id: tripSummary.tripId,
            train_1: tripSummary.train1No,
            train_2: tripSummary.train2No,
            interchange_station: tripSummary.stationCode,
            mobility_level: normalizedMobility,
            scheduled_arrival: tripSummary.estimatedArrival ?? null,
            scheduled_departure: tripSummary.scheduledDeparture ?? null,
            platform_1:
              typeof tripSummary.fromPlatform === "number"
                ? `PF ${tripSummary.fromPlatform}`
                : null,
            platform_2:
              typeof tripSummary.toPlatform === "number"
                ? `PF ${tripSummary.toPlatform}`
                : null,
            from_platform: tripSummary.fromPlatform ?? null,
            to_platform: tripSummary.toPlatform ?? null,
          },
          risk: snapshot.risk,
          fallbacks: snapshot.fallbacks,
          initialTripPayload: nextLambdaPayload,
          lastLatencyMs: snapshot.latencyMs,
          previousRawSnapshot: nextRaw ? prev.lastRawSnapshot : prev.previousRawSnapshot,
          lastRawSnapshot: nextRaw ?? prev.lastRawSnapshot,
          isLoadingRisk: false,
          isStale: false,
          radarError: null,
        }));
      } catch (err) {
        if (isAbortError(err) || seq !== seqRef.current) return;
        setState((prev) => ({
          ...prev,
          isLoadingRisk: false,
          radarError: toMessage(err),
        }));
      }
    },
    [cancelPending],
  );

  const removeSavedJourney = useCallback((tripId: string) => {
    setState((prev) => {
      const nextSaved = prev.savedJourneys.filter((j) => j.tripId !== tripId);
      persistSavedJourneysToStorage(nextSaved);
      const removingActive = prev.trip?.trip_id === tripId;
      if (removingActive) {
        activeTripIdRef.current = null;
      }
      return {
        ...prev,
        savedJourneys: nextSaved,
        trip: removingActive ? null : prev.trip,
        risk: removingActive ? null : prev.risk,
      };
    });
  }, []);

  const clearActiveTrip = useCallback(() => {
    activeTripIdRef.current = null;
    setState((prev) => ({
      ...prev,
      trip: null,
      risk: null,
      radarError: null,
      isLoadingRisk: false,
    }));
  }, []);

  const recheckJourney = useCallback(async (journey: SavedJourneyRecord): Promise<void> => {
    setState((prev) => ({ ...prev, recheckingId: journey.tripId }));
    try {
      const normalizedMobility = normalizeMobilityLevel(journey.mobility);
      const hasKeys =
        Boolean(journey.tripId) &&
        Boolean(journey.train1No) &&
        Boolean(journey.train2No) &&
        Boolean(journey.stationCode) &&
        typeof journey.fromPlatform === "number" &&
        typeof journey.toPlatform === "number" &&
        Boolean(journey.estimatedArrival) &&
        Boolean(journey.scheduledDeparture) &&
        Array.isArray(journey.recentSpeedsKmh) &&
        typeof journey.inFogCorridor === "boolean" &&
        typeof journey.currentHourIst === "number";

      const target = hasKeys
        ? buildLambdaTripPayload({
            trip_id: journey.tripId,
            train_1: journey.train1No,
            train_2: journey.train2No,
            interchange_station: journey.stationCode,
            mobility_level: normalizedMobility,
            fromPlatform: journey.fromPlatform,
            toPlatform: journey.toPlatform,
            estimatedArrival: journey.estimatedArrival,
            scheduledDeparture: journey.scheduledDeparture,
            recentSpeedsKmh: journey.recentSpeedsKmh,
            inFogCorridor: journey.inFogCorridor,
            currentHourIst: journey.currentHourIst,
          })
        : journey.tripId;

      const snapshot = await fetchDashboardSnapshot(target);
      setState((prev) => {
        const nextSaved = mergeJourneysById(prev.savedJourneys, [
          {
            ...journey,
            status: snapshot.risk.status,
            effectiveBufferMins: snapshot.risk.remaining_buffer_min,
            updatedAt: snapshot.risk.last_updated_at || new Date().toISOString(),
            isStale: false,
          },
        ]);
        persistSavedJourneysToStorage(nextSaved);
        return {
          ...prev,
          savedJourneys: nextSaved,
          recheckingId: null,
        };
      });
    } catch {
      setState((prev) => {
        const nextSaved = mergeJourneysById(prev.savedJourneys, [
          { ...journey, isStale: true },
        ]);
        persistSavedJourneysToStorage(nextSaved);
        return {
          ...prev,
          savedJourneys: nextSaved,
          recheckingId: null,
        };
      });
    }
  }, []);

  return {
    ...state,
    submitTrip,
    refreshRisk,
    refreshCatalog,
    selectTripById,
    removeSavedJourney,
    clearActiveTrip,
    recheckJourney,
    applySimulation,
    resetScenario,
  };
}
