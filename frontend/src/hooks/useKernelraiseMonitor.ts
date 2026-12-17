import { useCallback, useEffect, useRef, useState } from "react";
import {
  createMonitoredTrip,
  fetchDashboardSnapshot,
  resetDemoScenario,
  simulateFogDelay,
} from "@/api/kernelraise";
import type {
  CreateTripPayload,
  FallbackOption,
  RiskAssessment,
  SimulateDelayPayload,
  TripRecord,
} from "@/types/api";

const POLL_INTERVAL_MS = 30_000;

export interface MonitorState {
  trip: TripRecord | null;
  risk: RiskAssessment | null;
  fallbacks: FallbackOption[];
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

export function useKernelraiseMonitor(autoPollEnabled: boolean) {
  const [state, setState] = useState<MonitorState>({
    trip: null,
    risk: null,
    fallbacks: [],
    isSubmittingTrip: false,
    isLoadingRisk: false,
    isRefreshing: false,
    isStale: false,
    submitError: null,
    radarError: null,
  });

  const seqRef = useRef(0);
  const activeTripIdRef = useRef<string | null>(null);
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

        activeTripIdRef.current = snapshot.trip.trip_id;
        setState({
          trip: snapshot.trip,
          risk: snapshot.risk,
          fallbacks: snapshot.fallbacks,
          isSubmittingTrip: false,
          isLoadingRisk: false,
          isRefreshing: false,
          isStale: false,
          submitError: null,
          radarError: null,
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
      const snapshot = await fetchDashboardSnapshot(tripId, controller.signal);
      if (seq !== seqRef.current || activeTripIdRef.current !== tripId) return;

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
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

      const snapshot = await simulateFogDelay(payload, controller.signal);
      if (seq !== seqRef.current || activeTripIdRef.current !== payload.trip_id) return;

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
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

      const snapshot = await resetDemoScenario(tripId, controller.signal);
      if (seq !== seqRef.current || activeTripIdRef.current !== tripId) return;

      setState((prev) => ({
        ...prev,
        risk: snapshot.risk,
        fallbacks: snapshot.fallbacks,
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

  return {
    ...state,
    submitTrip,
    refreshRisk,
    applySimulation,
    resetScenario,
  };
}
