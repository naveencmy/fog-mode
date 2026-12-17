import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setRuntimeApiBaseUrl } from "@/api/client";
import { validateRiskAssessment } from "@/api/validators";
import { App } from "@/App";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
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

  it("Scenario 1: Safe Journey loads SAFE status, positive buffer, timeline, and does not invent numeric risk score", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        trip: {
          trip_id: "trip-safe-001",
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
    );

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Safe Journey/i }));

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

  it("Overview tab renders interactive Railway Hero, BorderBeamSearch, Speedometer, and Scrubber while keeping Journey default", () => {
    render(<App />);

    // Journey (Trip Setup) is the default initial screen
    expect(screen.getByText("Configure Your Rail Transfer")).toBeInTheDocument();

    // Navigate to Overview
    fireEvent.click(screen.getAllByRole("button", { name: /^Overview$/i })[0]);
    expect(screen.getByText(/RAIL TRANSIT CINEMA · LIVE SCRUB/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Predict multi-leg rail connections before fog breaks your transfer/i),
    ).toBeInTheDocument();

    // Release MetroHero scroll lock cleanly via Skip to Telemetry button
    fireEvent.click(screen.getByRole("button", { name: /Skip to Telemetry/i }));
    expect(document.body.style.position).toBe("");

    // Filter with BorderBeamSearch
    const search = screen.getByRole("searchbox", { name: /Search monitored train corridors/i });
    fireEvent.change(search, { target: { value: "Shatabdi" } });
    expect(screen.getByText(/Bhopal Shatabdi Express/i)).toBeInTheDocument();

    // Interactive Speedometer preview toggle
    fireEvent.click(screen.getByRole("button", { name: /Dense Fog Hold \(26 km\/h\)/i }));
    expect(screen.getByText("HOLD / FALLBACK")).toBeInTheDocument();

    // ChapterScrubber interaction
    const scrubberOption = screen.getByRole("option", { name: /08:30 Critical Threshold/i });
    fireEvent.click(scrubberOption);
    expect(scrubberOption).toHaveAttribute("aria-selected", "true");
  });

  it("Scenario 2 & 3 & 6: Fog Degradation -> Critical Fallback Recommendations -> Reset Demo", async () => {
    // 1. Initial trip submit -> SAFE
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        trip: {
          trip_id: "trip-fog-002",
          train_1: "12002",
          train_2: "12452",
          interchange_station: "CNB",
          mobility_level: "HEAVY_LUGGAGE",
          scheduled_arrival: "08:05",
          scheduled_departure: "08:30",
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
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+14")).toBeInTheDocument();
    });

    // 2. Open Demo Control & simulate +25 MIN -> AT_RISK
    fetchMock.mockResolvedValueOnce(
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
    );

    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("button", { name: /Apply simulation/i }));

    await waitFor(() => {
      expect(screen.getByText(/Backend recalculated risk for \+25 MIN — HIGH RISK/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Close panel/i }));

    await waitFor(() => {
      expect(
        within(screen.getByRole("main")).getByRole("status", { name: /Connection status: AT RISK/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Your available connection buffer is decreasing.")).toBeInTheDocument();
    expect(screen.getByText(/moving at 42 km\/h in dense fog/i)).toBeInTheDocument();

    // 3. Simulate +45 MIN -> CRITICAL + Fallbacks (Recommended vs Secondary + Availability badges)
    fetchMock.mockResolvedValueOnce(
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
    );

    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("radio", { name: /\+45 MIN — CRITICAL SCENARIO/i }));
    fireEvent.click(screen.getByRole("button", { name: /Apply simulation/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Backend recalculated risk for \+45 MIN — CRITICAL SCENARIO/i),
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
    expect(screen.getByText(/Alternative Service Review — TRAIN 22416/i)).toBeInTheDocument();
    expect(screen.getByText(/does not execute ticket reservations directly/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close dialog/i }));

    // 4. Scenario 6: Reset Demo restores baseline via backend
    fetchMock.mockResolvedValueOnce(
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
    );

    fireEvent.click(screen.getByRole("button", { name: /Open Demo Control panel/i }));
    fireEvent.click(screen.getByRole("button", { name: /Reset scenario/i }));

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
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        trip: {
          trip_id: "trip-stale-003",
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
    );

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));

    await waitFor(() => {
      expect(screen.getByText("+22")).toBeInTheDocument();
    });

    // Trigger refresh -> HTTP 503 failure
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "Service unavailable" }, 503));
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Showing last valid backend snapshot \(stale\)/i)).toBeInTheDocument();
    });
    // Last valid buffer remains visible
    expect(screen.getByText("+22")).toBeInTheDocument();

    // Retry succeeds
    fetchMock.mockResolvedValueOnce(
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
    );

    const retryAlert = screen.getByRole("alert");
    fireEvent.click(within(retryAlert).getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("+24")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Showing last valid backend snapshot/i)).not.toBeInTheDocument();
  });

  it("Scenario 5: CRITICAL with no fallback options shows empty state without fake recommendations", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        trip: {
          trip_id: "trip-empty-fb",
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
    );

    render(<App />);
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

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          trip: {
            trip_id: "trip-older",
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
      )
      .mockReturnValueOnce(staleRefreshPromise)
      .mockResolvedValueOnce(
        jsonResponse({
          trip: {
            trip_id: "trip-newer",
            train_1: "22436",
            train_2: "12004",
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
      );

    render(<App />);

    // 1. Load initial trip
    fireEvent.click(screen.getByRole("button", { name: /Monitor My Connection/i }));
    // Loader-2 railway loading state appears while pending
    expect(screen.getByRole("status", { name: /Loading railway telemetry/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("+20")).toBeInTheDocument();
    });

    // 2. Start slow refresh on older trip
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));

    // 3. Navigate back to Journey and submit newer trip
    fireEvent.click(screen.getAllByRole("button", { name: /^Journey$/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Safe Journey/i }));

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
});
