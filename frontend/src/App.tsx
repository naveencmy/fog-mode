import { useState } from "react";
import { getApiBaseUrl } from "@/api/client";
import { DemoControlDrawer } from "@/components/demo/DemoControlDrawer";
import { FallbackPanel } from "@/components/fallback/FallbackPanel";
import { OverviewScreen } from "@/components/overview/OverviewScreen";
import { LiveFogRadarScreen } from "@/components/radar/LiveFogRadarScreen";
import { AppShell, type AppRoute } from "@/components/shell/AppShell";
import { BackendSettingsDialog } from "@/components/shell/BackendSettingsDialog";
import { TripSetupScreen } from "@/components/trip/TripSetupScreen";
import { useKernelraiseMonitor } from "@/hooks/useKernelraiseMonitor";
import type { CreateTripPayload, SimulateDelayPayload } from "@/types/api";

export function App() {
  const [route, setRoute] = useState<AppRoute>("journey");
  const [demoOpen, setDemoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(() => getApiBaseUrl());

  const monitor = useKernelraiseMonitor(route === "radar");

  const handleSubmitTrip = async (payload: CreateTripPayload) => {
    const ok = await monitor.submitTrip(payload);
    if (ok) {
      setRoute("radar");
    }
  };

  const handleApplySimulation = async (payload: SimulateDelayPayload) => {
    await monitor.applySimulation(payload);
    setRoute("radar");
  };

  const handleResetScenario = async (tripId: string) => {
    await monitor.resetScenario(tripId);
    setRoute("radar");
  };

  return (
    <AppShell
      activeRoute={route}
      onNavigate={setRoute}
      activeTrip={monitor.trip}
      riskStatus={monitor.risk?.status ?? null}
      isMonitoring={Boolean(monitor.trip && monitor.risk && !monitor.isStale)}
      isSimulated={Boolean(monitor.risk?.is_simulated)}
      isStale={monitor.isStale}
      hasApiBaseUrl={Boolean(apiBaseUrl)}
      onOpenDemoControl={() => setDemoOpen(true)}
      onOpenConnectionSettings={() => setSettingsOpen(true)}
    >
      {route === "overview" ? (
        <OverviewScreen
          onGoToJourney={() => setRoute("journey")}
          onGoToRadar={() => setRoute("radar")}
          onOpenDemoControl={() => setDemoOpen(true)}
        />
      ) : route === "journey" ? (
        <TripSetupScreen
          isSubmitting={monitor.isSubmittingTrip}
          submitError={monitor.submitError}
          onSubmitTrip={handleSubmitTrip}
          onOpenConnectionSettings={() => setSettingsOpen(true)}
          hasApiBaseUrl={Boolean(apiBaseUrl)}
        />
      ) : (
        <LiveFogRadarScreen
          trip={monitor.trip}
          risk={monitor.risk}
          isLoading={monitor.isLoadingRisk}
          isRefreshing={monitor.isRefreshing}
          error={monitor.radarError}
          isStale={monitor.isStale}
          onRefresh={() => void monitor.refreshRisk()}
          onGoToSetup={() => setRoute("journey")}
          onOpenDemoControl={() => setDemoOpen(true)}
          fallbackSection={
            monitor.trip && monitor.risk?.status === "CRITICAL" ? (
              <FallbackPanel
                trip={monitor.trip}
                risk={monitor.risk}
                fallbacks={monitor.fallbacks}
              />
            ) : undefined
          }
        />
      )}

      <DemoControlDrawer
        open={demoOpen}
        onOpenChange={setDemoOpen}
        activeTrip={monitor.trip}
        isSimulated={Boolean(monitor.risk?.is_simulated)}
        currentSimulatedDelay={monitor.risk?.simulated_delay_min ?? null}
        onApplySimulation={handleApplySimulation}
        onResetScenario={handleResetScenario}
      />

      <BackendSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onSaved={(nextUrl) => setApiBaseUrl(nextUrl)}
      />
    </AppShell>
  );
}

export default App;
