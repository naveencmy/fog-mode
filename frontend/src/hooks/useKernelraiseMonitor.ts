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

export interface MonitorState {
  trip: TripRecord | null;
  risk: RiskAssessment | null;
  fallbacks: FallbackOption[];
  trips: BackendTripSummary[];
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
  return err instanceof DOMException && err.name === "AbortError";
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

        setState((prev) => ({
          ...prev,
          trip: snapshot.trip,
          risk: snapshot.risk,
          fallbacks: snapshot.fallbacks,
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
        }));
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
      setState((prev) => ({
        ...prev,
        trips: tripsRes.trips,
        stations: stationsRes.stations,
        secretsLoaded: tripsRes.secretsLoaded ?? stationsRes.secretsLoaded ?? null,
        isLoadingCatalog: false,
        catalogError: null,
      }));
    } catch (err) {
      if (isAbortError(err)) return;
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

  return {
    ...state,
    submitTrip,
    refreshRisk,
    refreshCatalog,
    selectTripById,
    applySimulation,
    resetScenario,
  };
}
