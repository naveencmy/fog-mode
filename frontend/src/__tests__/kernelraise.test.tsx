import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMMUTER_OFFLINE_MESSAGE, setRuntimeApiBaseUrl } from "@/api/client";
import { validateRiskAssessment } from "@/api/validators";
import { App } from "@/App";
import { CorridorMapSvg } from "@/components/radar/CorridorMapSvg";
import { OpsBottomDock } from "@/components/radar/OpsBottomDock";
import { TripSetupScreen } from "@/components/trip/TripSetupScreen";
import { AppModeProvider } from "@/context/AppModeContext";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_STATIONS = [
  {
    stationCode: "CNB",
    stationName: "Kanpur Central",
    lat: 26.4539,
    lon: 80.3512,
  },
  {
    stationCode: "NDLS",
    stationName: "New Delhi",
    lat: 28.6419,
    lon: 77.2194,
  },
];

const SAFE_CATALOG_TRIP = {
  tripId: "TRIP-101",
  train1No: "22436",
  train2No: "12004",
  stationCode: "CNB",
  fromPlatform: 1,
  toPlatform: 4,
  estimatedArrival: "10:15",
  scheduledDeparture: "11:40",
  mobility: "standard",
  recentSpeedsKmh: [96, 94, 92],
  inFogCorridor: false,
  currentHourIst: 10,
  status: "SAFE" as const,
  effectiveBufferMins: 62,
};

const FOG_CATALOG_TRIP = {
  tripId: "TRIP-202",
  train1No: "12002",
  train2No: "12452",
  stationCode: "CNB",
  fromPlatform: 2,
  toPlatform: 7,
  estimatedArrival: "02:10",
  scheduledDeparture: "02:46",
  mobility: "luggage",
  recentSpeedsKmh: [33, 30, 28],
  inFogCorridor: true,
  currentHourIst: 2,
  status: "AT_RISK" as const,
  effectiveBufferMins: 14,
};

type EvaluateResolver = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Response | Promise<Response>;

function setupCatalogAndEvaluateMock(
  fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
  options: {
    trips?: unknown[];
    stations?: unknown[];
    secretsLoaded?: boolean;
    secretsSource?: string;
    evaluateQueue?: EvaluateResolver[];
  },
) {
  const queue = [...(options.evaluateQueue ?? [])];
  fetchMock.mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/trips")) {
      return jsonResponse({
        trips: options.trips ?? [SAFE_CATALOG_TRIP],
        ...(typeof options.secretsLoaded === "boolean"
          ? { secretsLoaded: options.secretsLoaded }
          : {}),
        ...(options.secretsSource ? { secretsSource: options.secretsSource } : {}),
      });
    }
    if (url.endsWith("/stations")) {
      return jsonResponse({
        stations: options.stations ?? SAMPLE_STATIONS,
        ...(typeof options.secretsLoaded === "boolean"
          ? { secretsLoaded: options.secretsLoaded }
          : {}),
        ...(options.secretsSource ? { secretsSource: options.secretsSource } : {}),
      });
    }
    if (url.endsWith("/evaluate-trip")) {
      const next = queue.shift();
      if (!next) {
        throw new Error("Unexpected /evaluate-trip request without queued mock response.");
      }
      return next(input, init);
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  });
}

describe("Kernelraise QA Scenarios", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setRuntimeApiBaseUrl("https://api.kernelraise.example.com/prod");
    fetchMock.mockReset();
  });

  afterEach(() => {
    setRuntimeApiBaseUrl("");
    vi.unstubAllGlobals();
  });

  it("Scenario 1: Live catalog trip loads SAFE status, positive buffer, timeline, and does not invent numeric risk score", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [SAFE_CATALOG_TRIP],
      secretsLoaded: true,
      secretsSource: "localstack-secrets-manager",
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-101",
              train_1: "22436",
              train_2: "12004",
              interchange_station: "CNB",
              mobility_level: "SOLO",
              scheduled_arrival: "10:15",
              scheduled_departure: "11:40",
            },
            risk: {
              status: "SAFE",
              remaining_buffer_min: 62,
              raw_buffer_min: 85,
              transfer_requirement_min: 18,
              predicted_delay_min: 5,
              mobility_factor: 1.0,
              fog_velocity_kmh: 96,
              last_updated_at: "2026-12-17T05:15:00Z",
              is_simulated: false,
            },
          }),
      ],
    });

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 22436 \(10:15\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+62")).toBeInTheDocument();
    });

    expect(
      within(screen.getByRole("main")).getByRole("status", { name: /Connection status: SAFE/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Your current connection buffer is sufficient.")).toBeInTheDocument();
    expect(screen.getByText(/Qualitative/i)).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: /Train 1 fog-zone speedometer/i })).toBeInTheDocument();
    expect(screen.getByRole("listbox", { name: /Live journey checkpoint scrubber/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Railway track schematic/i })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: /CNB INTERCHANGE · ACTIVE LEG BOARD/i })).toBeInTheDocument();
    const timeline = screen.getByRole("list", { name: /Journey stages/i });
    expect(within(timeline).getByText("Train 22436")).toBeInTheDocument();
    expect(within(timeline).getByText(/Train 12004 Departure/i)).toBeInTheDocument();
  });

  it("Full-screen landing cinema transitions to Overview/Journey dashboard with live catalog data, Replay Intro, and empty-state safety", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [SAFE_CATALOG_TRIP, FOG_CATALOG_TRIP],
      stations: SAMPLE_STATIONS,
      secretsLoaded: true,
    });

    render(<App />);

    // Initial load is full-screen landing cinema without sidebar or dashboard header
    expect(screen.getByText(/RAIL TRANSIT CINEMA · LIVE SCRUB/i)).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: /Primary navigation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open Demo Control panel/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/guglielmogiannattasio/i)).not.toBeInTheDocument();

    // Enter Dashboard -> Overview screen with sticky left sidebar and live catalog
    fireEvent.click(screen.getByRole("button", { name: /Enter Dashboard/i }));
    expect(document.body.style.position).toBe("");
    const sidebar = screen.getByRole("complementary", { name: /Primary navigation/i });
    expect(sidebar).toHaveClass("lg:sticky", "lg:top-0", "lg:h-screen");
    expect(
      screen.getByText(/Calm, predictive rail transfers through winter fog\./i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Kanpur Central")).toBeInTheDocument();
    });
    expect(screen.getByText("Supported Hubs")).toBeInTheDocument();
    expect(screen.getByText("New Delhi")).toBeInTheDocument();

    // Search filters live corridors and updates active-corridor empty copy when unmatched
    const search = screen.getByRole("searchbox", { name: /Search monitored train corridors/i });
    expect(search).toHaveAttribute("placeholder", "Search live train or station...");
    fireEvent.change(search, { target: { value: "UNMATCHED-TRAIN" } });
    expect(screen.getByText(/No active corridor matched/i)).toBeInTheDocument();
    expect(screen.queryByText(/reference corridor/i)).not.toBeInTheDocument();

    // Replay Intro returns to full-screen landing, then Configure Journey enters Journey tab
    fireEvent.click(screen.getByRole("button", { name: /Replay intro cinema/i }));
    expect(screen.getByText(/RAIL TRANSIT CINEMA · LIVE SCRUB/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    expect(screen.getByText("Configure Your Rail Transfer")).toBeInTheDocument();
  });

  it("OverviewScreen renders awaiting telemetry instead of 0 km/h when trips catalog is empty", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [],
      stations: [],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Enter Dashboard/i }));

    await waitFor(() => {
      expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
    });
    expect(screen.getByText("Awaiting telemetry")).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: /Locomotive Speedometer/i })).toHaveAttribute(
      "aria-valuetext",
      "Velocity not supplied",
    );

    // Switching to Ops / AWS mode reveals the backend-specific empty catalog message
    fireEvent.click(screen.getByRole("button", { name: /^Ops \/ AWS$/i }));
    expect(
      screen.getByText(/No active monitored trips returned from the backend yet/i),
    ).toBeInTheDocument();
  });

  it("Scrubbing to the end of the landing cinema transitions cleanly into the Overview dashboard", async () => {
    setupCatalogAndEvaluateMock(fetchMock, { trips: [], stations: [] });
    render(<App />);

    expect(screen.getByText(/RAIL TRANSIT CINEMA · LIVE SCRUB/i)).toBeInTheDocument();
    fireEvent.wheel(window, { deltaY: 2500 });
    fireEvent.wheel(window, { deltaY: 100 });

    expect(document.body.style.position).toBe("");
    expect(
      screen.getByText(/Calm, predictive rail transfers through winter fog\./i),
    ).toBeInTheDocument();
  });

  it("Submits night Indo-Gangetic fog trip from live catalog with all 12 Lambda keys", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "HEAVY_LUGGAGE",
              scheduled_arrival: "02:10",
              scheduled_departure: "02:46",
            },
            risk: {
              status: "AT_RISK",
              remaining_buffer_min: 14,
              raw_buffer_min: 36,
              transfer_requirement_min: 10,
              predicted_delay_min: 12,
              mobility_factor: 1.3,
              fog_velocity_kmh: 33,
              last_updated_at: "2026-12-17T02:10:00Z",
              is_simulated: false,
            },
          }),
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).endsWith("/evaluate-trip")),
      ).toBe(true);
    });

    const evalCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/evaluate-trip"));
    const requestBody = JSON.parse(String(evalCall?.[1]?.body));
    expect(requestBody).toMatchObject({
      tripId: "TRIP-202",
      train1No: "12002",
      train2No: "12452",
      stationCode: "CNB",
      fromPlatform: 2,
      toPlatform: 7,
      estimatedArrival: "02:10",
      scheduledDeparture: "02:46",
      mobility: "luggage",
      recentSpeedsKmh: [33, 30, 28],
      inFogCorridor: true,
      currentHourIst: 2,
    });
  });

  it("Scenario 2 & 3 & 6: Fog Degradation -> Critical Fallback Recommendations -> Reset Demo", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      secretsLoaded: true,
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "HEAVY_LUGGAGE",
              scheduled_arrival: "02:10",
              scheduled_departure: "02:46",
            },
            risk: {
              status: "SAFE",
              remaining_buffer_min: 14,
              raw_buffer_min: 25,
              transfer_requirement_min: 11,
              predicted_delay_min: 0,
              mobility_factor: 1.3,
              fog_velocity_kmh: 88,
              last_updated_at: "2026-12-17T05:15:00Z",
              is_simulated: false,
            },
          }),
        () =>
          jsonResponse({
            status: "AT_RISK",
            remaining_buffer_min: 3,
            raw_buffer_min: 25,
            transfer_requirement_min: 11,
            predicted_delay_min: 25,
            mobility_factor: 1.3,
            fog_velocity_kmh: 42,
            last_updated_at: "2026-12-17T05:16:00Z",
            is_simulated: true,
            simulated_delay_min: 25,
            explanation:
              "Your connection is at risk because Train 12002 is moving at 42 km/h in dense fog.",
          }),
        () =>
          jsonResponse({
            status: "CRITICAL",
            remaining_buffer_min: -18,
            raw_buffer_min: 25,
            transfer_requirement_min: 11,
            predicted_delay_min: 45,
            mobility_factor: 1.3,
            fog_velocity_kmh: 28,
            last_updated_at: "2026-12-17T05:17:00Z",
            is_simulated: true,
            simulated_delay_min: 45,
            fallbacks: [
              {
                id: "fb-1",
                service_type: "TRAIN",
                service_number: "22416",
                departure_time: "09:15",
                platform: "7",
                availability: "18 seats",
                availability_source: "LIVE",
                estimated_arrival: "12:10",
                is_recommended: true,
              },
              {
                id: "fb-2",
                service_type: "BUS",
                service_number: "UPSRTC-404",
                departure_time: "09:40",
                platform: "Gate 2",
                availability: "Demo 12 seats",
                availability_source: "DEMO_INVENTORY",
                estimated_arrival: "13:25",
                is_recommended: false,
              },
            ],
          }),
        () =>
          jsonResponse({
            status: "SAFE",
            remaining_buffer_min: 14,
            raw_buffer_min: 25,
            transfer_requirement_min: 11,
            predicted_delay_min: 0,
            mobility_factor: 1.3,
            fog_velocity_kmh: 88,
            last_updated_at: "2026-12-17T05:18:00Z",
            is_simulated: false,
          }),
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+14")).toBeInTheDocument();
    });
    expect(screen.getByText("Standby Recovery Ready")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open Demo Control panel/i })).not.toBeInTheDocument();

    // Switch to Ops / AWS mode to access Demo Control
    fireEvent.click(screen.getByRole("button", { name: /^Ops \/ AWS$/i }));
    expect(document.documentElement.dataset.theme).toBe("ops");

    // 2. Open Demo Control & simulate Stage 2 (AT_RISK)
    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("button", { name: /Apply simulation/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Backend recalculated risk for Stage 2 • Fog Belt \(AT_RISK\)/i),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Close panel/i }));

    await waitFor(() => {
      expect(
        within(screen.getByRole("main")).getByRole("status", { name: /Connection status: AT RISK/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Your available connection buffer is decreasing.")).toBeInTheDocument();
    expect(screen.getAllByText(/moving at 42 km\/h in dense fog/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Standby Recovery Ready")).toBeInTheDocument();

    // 3. Simulate Stage 3 (CRITICAL) + Fallbacks
    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("radio", { name: /Stage 3 • Dense Fog \(CRITICAL\)/i }));
    fireEvent.click(screen.getByRole("button", { name: /Apply simulation/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Backend recalculated risk for Stage 3 • Dense Fog \(CRITICAL\)/i),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Close panel/i }));

    await waitFor(() => {
      expect(
        within(screen.getByRole("main")).getByRole("status", { name: /Connection status: CRITICAL/i }),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("-18")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: /CNB ALTERNATIVE DEPARTURES/i })).toBeInTheDocument();
    expect(screen.getByText("Recommended Alternative")).toBeInTheDocument();
    expect(screen.getByText(/Live Availability/i)).toBeInTheDocument();
    expect(screen.getByText(/Demo Inventory/i)).toBeInTheDocument();

    // Open Review Alternative modal (read-only, no fake booking)
    const reviewButtons = screen.getAllByRole("button", { name: /Review Alternative/i });
    fireEvent.click(reviewButtons[0]);
    expect(
      screen.getByRole("heading", { name: /Alternative Service Review — TRAIN 22416/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/does not execute ticket reservations directly/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close dialog/i }));

    // 4. Scenario 6: Reset Scenario restores baseline via backend
    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("button", { name: /Reset Scenario/i }));

    await waitFor(() => {
      expect(screen.getByText(/Original scenario restored via backend/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Close panel/i }));

    await waitFor(() => {
      expect(
        within(screen.getByRole("main")).getByRole("status", { name: /Connection status: SAFE/i }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Recommended Alternative")).not.toBeInTheDocument();
  });

  it("Scenario 4: API Failure retains last valid snapshot with clear stale-data banner and allows retry", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "SOLO",
            },
            risk: {
              status: "SAFE",
              remaining_buffer_min: 22,
              raw_buffer_min: 30,
              transfer_requirement_min: 8,
              predicted_delay_min: 0,
              mobility_factor: 1.0,
              fog_velocity_kmh: 92,
              last_updated_at: "2026-12-17T05:15:00Z",
              is_simulated: false,
            },
          }),
        () => jsonResponse({ error: "Service unavailable" }, 503),
        () =>
          jsonResponse({
            status: "SAFE",
            remaining_buffer_min: 24,
            raw_buffer_min: 30,
            transfer_requirement_min: 6,
            predicted_delay_min: 0,
            mobility_factor: 1.0,
            fog_velocity_kmh: 95,
            last_updated_at: "2026-12-17T05:19:00Z",
            is_simulated: false,
          }),
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+22")).toBeInTheDocument();
    });

    // Trigger refresh -> HTTP 503 failure (Commuter mode shows passenger-friendly offline message)
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));

    await waitFor(() => {
      expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Showing last valid backend snapshot/i)).not.toBeInTheDocument();
    expect(screen.getByText("+22")).toBeInTheDocument();

    // Retry succeeds
    const retryAlert = screen.getByRole("alert");
    fireEvent.click(within(retryAlert).getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("+24")).toBeInTheDocument();
    });
    expect(screen.queryByText(COMMUTER_OFFLINE_MESSAGE)).not.toBeInTheDocument();
  });

  it("Scenario 5: CRITICAL with no fallback options shows empty state without fake recommendations", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "ELDERLY_WHEELCHAIR",
            },
            risk: {
              status: "CRITICAL",
              remaining_buffer_min: -12,
              raw_buffer_min: 25,
              transfer_requirement_min: 20,
              predicted_delay_min: 17,
              mobility_factor: 1.8,
              fog_velocity_kmh: 30,
              last_updated_at: "2026-12-17T05:20:00Z",
              is_simulated: false,
              fallbacks: [],
            },
          }),
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("No Fallback Alternatives Available")).toBeInTheDocument();
    });
    expect(screen.getByText(/Contact station helpdesk at CNB/i)).toBeInTheDocument();
  });

  it("Validator rejects invalid untrusted backend risk status", () => {
    expect(() =>
      validateRiskAssessment({
        status: "UNKNOWN_STATUS",
        remaining_buffer_min: 12,
      }),
    ).toThrow(/Invalid or missing backend risk status/i);
  });

  it("Prevents stale responses from an earlier trip refresh from overwriting newer trip data", async () => {
    let resolveStaleRefresh!: (value: Response) => void;
    const staleRefreshPromise = new Promise<Response>((resolve) => {
      resolveStaleRefresh = resolve;
    });

    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      evaluateQueue: [
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "HEAVY_LUGGAGE",
            },
            risk: {
              status: "SAFE",
              remaining_buffer_min: 20,
              raw_buffer_min: 30,
              transfer_requirement_min: 10,
              predicted_delay_min: 0,
              mobility_factor: 1.3,
              fog_velocity_kmh: 85,
              last_updated_at: "2026-12-17T05:24:00Z",
              is_simulated: false,
            },
          }),
        () => staleRefreshPromise,
        () =>
          jsonResponse({
            trip: {
              trip_id: "TRIP-202",
              train_1: "12002",
              train_2: "12452",
              interchange_station: "CNB",
              mobility_level: "SOLO",
            },
            risk: {
              status: "SAFE",
              remaining_buffer_min: 55,
              raw_buffer_min: 75,
              transfer_requirement_min: 20,
              predicted_delay_min: 0,
              mobility_factor: 1.0,
              fog_velocity_kmh: 98,
              last_updated_at: "2026-12-17T05:25:00Z",
              is_simulated: false,
            },
          }),
      ],
    });

    render(<App />);

    // 1. Enter Journey and load initial trip
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    expect(screen.getByRole("status", { name: /Loading railway telemetry/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("+20")).toBeInTheDocument();
    });

    // 2. Start slow refresh on older trip
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));

    // 3. Navigate back to Journey and resubmit
    fireEvent.click(screen.getAllByRole("button", { name: /^Journey$/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+55")).toBeInTheDocument();
    });

    // 4. Resolve older refresh late; it must NOT overwrite "+55"
    resolveStaleRefresh(
      jsonResponse({
        status: "CRITICAL",
        remaining_buffer_min: -99,
        raw_buffer_min: 25,
        transfer_requirement_min: 15,
        predicted_delay_min: 109,
        mobility_factor: 1.3,
        fog_velocity_kmh: 15,
        last_updated_at: "2026-12-17T05:24:30Z",
        is_simulated: false,
      }),
    );

    await waitFor(() => {
      expect(screen.getByText("+55")).toBeInTheDocument();
    });
    expect(screen.queryByText("-99")).not.toBeInTheDocument();
  });

  it("Commuter mode enforces strict DOM isolation across Overview, Journey, Radar, and error states", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      secretsLoaded: true,
      secretsSource: "aws-secrets-manager",
      evaluateQueue: [
        () => jsonResponse({ error: "API Gateway timeout" }, 502),
        () =>
          jsonResponse({
            tripId: "TRIP-202",
            status: "SAFE",
            riskScore: 18,
            effectiveBufferMins: 42,
            rawBufferMins: 60,
            platformPenaltyMins: 12,
            adjustedTransferMins: 16,
            fogVelocityPenaltyMins: 2,
            mobilityMultiplier: 1.3,
            reasons: ["Clear track approach through Kanpur corridor."],
            fallback: null,
            updatedAt: "2026-12-17T05:15:00Z",
            alertSent: false,
            snsMessageId: "sns-hidden-123",
            telemetry: {
              secretsLoaded: true,
              secretsSource: "aws-secrets-manager",
            },
          }),
        () => jsonResponse({ error: "Service unavailable" }, 503),
      ],
    });

    const assertZeroOpsJargon = () => {
      const text = document.body.textContent ?? "";
      expect(text).not.toMatch(/Demo Control/i);
      expect(text).not.toMatch(/Simulate Delay/i);
      expect(text).not.toMatch(/SNS MessageId/i);
      expect(text).not.toMatch(/EventBridge/i);
      expect(text).not.toMatch(/DynamoDB/i);
      expect(text).not.toMatch(/Inspect Raw JSON Diff/i);
      expect(text).not.toMatch(/API Gateway/i);
      expect(text).not.toMatch(/Secrets:\s*AWS SM|AWS SM/i);
      expect(text).not.toMatch(/Configure API URL/i);
      expect(text).not.toMatch(/Connect API/i);
      expect(text).not.toMatch(/API URL Unset/i);
      expect(text).not.toMatch(/API Configured/i);
      expect(text).not.toMatch(/Service URL/i);
      expect(text).not.toMatch(/VITE_API_BASE_URL/i);
      expect(text).not.toMatch(/\bbackend\b/i);
      expect(text).not.toMatch(/\b\d+\s*ms\b/);
    };

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Enter Dashboard/i }));

    expect(document.documentElement.dataset.theme).toBe("commuter");
    expect(screen.queryByRole("button", { name: /Open Demo Control panel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Configure API URL/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /API URL Unset/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect API/i })).not.toBeInTheDocument();
    assertZeroOpsJargon();

    // Check Journey screen and failed submit in Commuter mode
    fireEvent.click(screen.getAllByRole("button", { name: /^Journey$/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    assertZeroOpsJargon();

    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    await waitFor(() => {
      expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
    });
    assertZeroOpsJargon();

    // Resubmit succeeds -> inspect Live Fog Radar in Commuter mode
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    await waitFor(() => {
      expect(screen.getByText("+42")).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Ops AWS Telemetry Audit Strip/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Simulate Delay/i })).not.toBeInTheDocument();
    assertZeroOpsJargon();

    // Refresh failure in Radar -> stale banner uses COMMUTER_OFFLINE_MESSAGE without backend wording
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));
    await waitFor(() => {
      expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
    });
    assertZeroOpsJargon();
  });

  it("Opening BackendSettingsDialog in Ops / AWS mode and switching to Commuter auto-closes and unmounts it", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      stations: SAMPLE_STATIONS,
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Enter Dashboard/i }));

    // Switch to Ops / AWS mode
    fireEvent.click(screen.getByRole("button", { name: /^Ops \/ AWS$/i }));
    expect(document.documentElement.dataset.theme).toBe("ops");
    expect(screen.getByText("API Configured")).toBeInTheDocument();

    // Open BackendSettingsDialog
    fireEvent.click(screen.getByRole("button", { name: /Configure API URL/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Backend API Endpoint")).toBeInTheDocument();

    // Switch back to Commuter mode while dialog is open -> dialog closes and unmounts
    fireEvent.click(screen.getByRole("button", { name: /^Commuter$/i, hidden: true }));
    expect(document.documentElement.dataset.theme).toBe("commuter");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Backend API Endpoint")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Configure API URL/i })).not.toBeInTheDocument();
  });

  it("Ops / AWS toggle reveals Demo Control, Audit Strip with Secrets: AWS SM indicator, Raw JSON Diff, and unmounts cleanly", async () => {
    setupCatalogAndEvaluateMock(fetchMock, {
      trips: [FOG_CATALOG_TRIP],
      evaluateQueue: [
        // 1. Initial evaluation omits telemetry.secretsLoaded and catalog omits secretsLoaded -> Standby
        () =>
          jsonResponse({
            tripId: "TRIP-202",
            status: "CRITICAL",
            riskScore: 91,
            effectiveBufferMins: -17,
            rawBufferMins: 36,
            platformPenaltyMins: 18,
            adjustedTransferMins: 23,
            fogVelocityPenaltyMins: 30,
            mobilityMultiplier: 1.3,
            reasons: [
              "Fog-zone velocity dropped below 35 km/h between 23:00–07:00 IST.",
              "Heavy luggage mobility multiplier (1.3x) increased platform transfer time.",
            ],
            fallback: {
              trainNo: "22416",
              name: "Vande Bharat Link",
              departure: "03:40",
              platform: 7,
              bufferAfterArrivalMins: 54,
            },
            updatedAt: "2026-12-17T02:26:00Z",
            alertSent: false,
          }),
        // 2. Stage 1 simulation includes telemetry.secretsLoaded: true -> Loaded
        () =>
          jsonResponse({
            tripId: "TRIP-202",
            status: "SAFE",
            riskScore: 12,
            effectiveBufferMins: 28,
            rawBufferMins: 36,
            platformPenaltyMins: 6,
            adjustedTransferMins: 8,
            fogVelocityPenaltyMins: 0,
            mobilityMultiplier: 1.3,
            reasons: ["Clear track corridor at 62 km/h."],
            fallback: null,
            updatedAt: "2026-12-17T02:27:00Z",
            alertSent: true,
            snsMessageId: "sns-msg-009",
            telemetry: {
              weatherSource: "Open-Meteo Live",
              visibilityMeters: 180,
              railSource: "NTES Feed",
              engineVersion: "Deterministic v1",
              secretsLoaded: true,
              secretsSource: "localstack-secrets-manager",
            },
          }),
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));
    await waitFor(() => {
      expect(screen.getByText(/Train 12002 \(02:10\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("-17")).toBeInTheDocument();
    });

    expect(screen.getByRole("meter", { name: /Connection Risk Index/i })).toHaveAttribute(
      "aria-valuenow",
      "91",
    );
    expect(screen.getByText("Transfer Deficit")).toBeInTheDocument();
    expect(screen.getByText("1.3x walk")).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Risk evaluation reasons")).getByText(
        /Heavy luggage mobility multiplier/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/RAIL 22416/i)).toBeInTheDocument();
    expect(screen.getByText(/\+54m buffer/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NaN/);

    // Toggle to Ops / AWS mode
    fireEvent.click(screen.getByRole("button", { name: /^Ops \/ AWS$/i }));
    expect(document.documentElement.dataset.theme).toBe("ops");

    const auditStrip = screen.getByLabelText("Ops AWS Telemetry Audit Strip");
    expect(within(auditStrip).getByText("Deterministic v1")).toBeInTheDocument();
    expect(within(auditStrip).getByText("Open-Meteo")).toBeInTheDocument();
    expect(within(auditStrip).getByText("Stored / Fallback")).toBeInTheDocument();
    expect(within(auditStrip).getByText("EventBridge 5m")).toBeInTheDocument();
    expect(within(auditStrip).getByText("DynamoDB")).toBeInTheDocument();
    expect(within(auditStrip).getByText("No alert dispatched")).toBeInTheDocument();
    expect(within(auditStrip).getByLabelText("Secrets: AWS SM standby")).toBeInTheDocument();
    expect(within(auditStrip).getByText("AWS SM")).toBeInTheDocument();
    expect(within(auditStrip).getByText("Standby")).toBeInTheDocument();

    // Collapsible Raw JSON Diff starts collapsed, expands baseline snapshot
    const diffToggle = within(auditStrip).getByRole("button", { name: /Inspect Raw JSON Diff/i });
    expect(diffToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(diffToggle);
    expect(diffToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Initial evaluation payload \(baseline snapshot\)/i)).toBeInTheDocument();

    // Open Demo Control drawer and apply Stage 1 • Clear (SAFE) with secretsLoaded: true
    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    const stage1Radio = screen.getByRole("radio", { name: /Stage 1 • Clear \(SAFE\)/i });
    expect(stage1Radio).toHaveTextContent(/62, 58, 55 km\/h/);
    expect(stage1Radio).toHaveTextContent(/02:10 → 02:46 IST/);
    expect(screen.getByRole("radio", { name: /Stage 2 • Fog Belt \(AT_RISK\)/i })).toHaveTextContent(
      /40, 32, 27 km\/h/,
    );
    expect(
      screen.getByRole("radio", { name: /Stage 3 • Dense Fog \(CRITICAL\)/i }),
    ).toHaveTextContent(/26, 20, 16 km\/h/);

    fireEvent.click(stage1Radio);
    fireEvent.click(screen.getByRole("button", { name: /Apply simulation/i }));

    await waitFor(() => {
      expect(screen.getByText("+28")).toBeInTheDocument();
    });

    expect(within(auditStrip).getByText("NTES Feed")).toBeInTheDocument();
    expect(within(auditStrip).getByText("sns-msg-009")).toBeInTheDocument();
    expect(within(auditStrip).getByLabelText("Secrets: AWS SM loaded")).toBeInTheDocument();
    expect(within(auditStrip).getByText("Loaded")).toBeInTheDocument();
    expect(within(auditStrip).getByText(/Changed keys since previous evaluation/i)).toBeInTheDocument();

    // Ensure secret names/values never leak into DOM
    expect(document.body.textContent).not.toMatch(/RAIL_API_KEY|OPEN_METEO_API_KEY|LOCALSTACK_AUTH_TOKEN|fog-mode\/dev\/credentials/);

    // Switching back to Commuter while drawer is open closes & unmounts DemoControlDrawer + Audit Strip
    fireEvent.click(screen.getByRole("button", { name: /^Commuter$/i, hidden: true }));
    expect(document.documentElement.dataset.theme).toBe("commuter");
    expect(screen.queryByRole("dialog", { name: /Demo Control/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open Demo Control panel/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Ops AWS Telemetry Audit Strip")).not.toBeInTheDocument();
  });

  it("OpsBottomDock and CorridorMapSvg render null-safe telemetry and dynamic hub counts without mock fallbacks", () => {
    const { container } = render(
      <div>
        <OpsBottomDock
          risk={{
            status: "SAFE",
            remaining_buffer_min: 15,
            raw_buffer_min: 30,
            transfer_requirement_min: 15,
            predicted_delay_min: 0,
            mobility_factor: 1.0,
            fog_velocity_kmh: null,
            last_updated_at: "2026-12-17T05:15:00Z",
            is_simulated: false,
          }}
          lastLatencyMs={null}
          activeTripsCount={2}
        />
        <CorridorMapSvg
          activeStationCode="NDLS"
          stations={SAMPLE_STATIONS}
          status="SAFE"
          inFogCorridor={false}
        />
        <CorridorMapSvg
          activeStationCode=""
          stations={[]}
          status="SAFE"
          inFogCorridor={false}
        />
      </div>,
    );

    expect(screen.queryByText(/\+23 km\/h/)).not.toBeInTheDocument();
    expect(container.textContent).toContain("—");
    expect(screen.getByText("2-Hub Rail Corridor")).toBeInTheDocument();
    expect(screen.getByText("Live Rail Corridor")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Interactive 2D SVG corridor map centered on NDLS/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Interactive 2D SVG corridor map centered on Corridor/i }),
    ).toBeInTheDocument();
  });

  it("TripSetupScreen hides API setup in Commuter mode, shows COMMUTER_OFFLINE_MESSAGE when unset, and deduplicates banner in Ops / AWS mode", () => {
    setRuntimeApiBaseUrl("");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Configure Journey/i }));

    // Commuter mode: zero API config triggers/text, passenger-friendly offline message instead
    expect(screen.queryByRole("button", { name: /Connect API/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /API URL Unset/i })).not.toBeInTheDocument();
    expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(
      /Connect API|Configure API URL|API URL Unset|API Gateway|VITE_API_BASE_URL|Service URL|DynamoDB|AWS SM|\bbackend\b/i,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText(COMMUTER_OFFLINE_MESSAGE).length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).not.toMatch(
      /Connect API|Configure API URL|API URL Unset|API Gateway|VITE_API_BASE_URL|Service URL|DynamoDB|AWS SM|\bbackend\b/i,
    );

    // Switch to Ops / AWS mode: single deduplicated Connect API banner + API URL Unset badge preserved
    fireEvent.click(screen.getByRole("button", { name: /^Ops \/ AWS$/i }));
    expect(screen.getByText("API URL Unset")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Connect API/i })).toHaveLength(1);
    expect(screen.queryByText(/Unable to start monitoring/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    expect(screen.queryByText(/Unable to start monitoring/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Connect API/i })).toHaveLength(1);
  });

  it("TripSetupScreen in Commuter mode shows COMMUTER_OFFLINE_MESSAGE without opening settings when submitting with unset API URL and preloaded catalog", () => {
    const onOpenConnectionSettings = vi.fn();
    const onSubmitTrip = vi.fn(async () => {});

    render(
      <AppModeProvider>
        <TripSetupScreen
          isSubmitting={false}
          submitError={null}
          onSubmitTrip={onSubmitTrip}
          onOpenConnectionSettings={onOpenConnectionSettings}
          hasApiBaseUrl={false}
          trips={[FOG_CATALOG_TRIP]}
          stations={SAMPLE_STATIONS}
        />
      </AppModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    expect(onOpenConnectionSettings).not.toHaveBeenCalled();
    expect(onSubmitTrip).not.toHaveBeenCalled();
    expect(screen.getByText("Unable to start monitoring")).toBeInTheDocument();
    expect(screen.getByText(COMMUTER_OFFLINE_MESSAGE)).toBeInTheDocument();
  });
});
