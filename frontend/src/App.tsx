import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/api/client";
import { DemoControlDrawer } from "@/components/demo/DemoControlDrawer";
import { FallbackPanel } from "@/components/fallback/FallbackPanel";
import { OverviewScreen } from "@/components/overview/OverviewScreen";
import { LiveFogRadarScreen } from "@/components/radar/LiveFogRadarScreen";
import { AppShell, type AppRoute } from "@/components/shell/AppShell";
import { BackendSettingsDialog } from "@/components/shell/BackendSettingsDialog";
import { TripSetupScreen } from "@/components/trip/TripSetupScreen";
import MetroHero from "@/components/ui/scroll-locked-video-hero";
import { AppModeProvider, useAppMode } from "@/context/AppModeContext";
import { useKernelraiseMonitor } from "@/hooks/useKernelraiseMonitor";
import type { CreateTripPayload, SimulateDelayPayload } from "@/types/api";

function AppContent() {
  const [showIntro, setShowIntro] = useState(true);
  const [route, setRoute] = useState<AppRoute>("overview");
  const [demoOpen, setDemoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(() => getApiBaseUrl());
  const reduceMotion = useReducedMotion() ?? false;
  const { isOps } = useAppMode();

  const monitor = useKernelraiseMonitor(!showIntro && route === "radar");

  useEffect(() => {
    if (!showIntro && apiBaseUrl) {
      const controller = new AbortController();
      void monitor.refreshCatalog(controller.signal);
      return () => controller.abort();
    }
    return undefined;
  }, [showIntro, apiBaseUrl, monitor.refreshCatalog]);

  useEffect(() => {
    if (!isOps) {
      setDemoOpen(false);
      setSettingsOpen(false);
    }
  }, [isOps]);

  const handleOpenDemoControl = () => {
    if (isOps) {
      setDemoOpen(true);
    }
  };

  const handleOpenConnectionSettings = () => {
    if (isOps) {
      setSettingsOpen(true);
    }
  };

  const enterDashboard = (targetRoute: AppRoute = "overview") => {
    setRoute(targetRoute);
    setShowIntro(false);
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  };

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

  if (showIntro) {
    return (
      <main className="min-h-dvh w-full bg-[#060C0D] text-[#E8F6F7]">
        <MetroHero
          title="KERNELRAISE"
          scrollHint="SCROLL TO SCRUB TRANSIT"
          tagline="Every winter rail connection, predicted before fog hits."
          onEnterDashboard={() => enterDashboard("overview")}
          onConfigureJourney={() => enterDashboard("journey")}
          onScrollComplete={() => enterDashboard("overview")}
        />
      </main>
    );
  }

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.35, ease: "easeOut" }}
    >
      <AppShell
        activeRoute={route}
        onNavigate={setRoute}
        onReplayIntro={() => setShowIntro(true)}
        activeTrip={monitor.trip}
        riskStatus={monitor.risk?.status ?? null}
        isMonitoring={Boolean(monitor.trip && monitor.risk && !monitor.isStale)}
        isSimulated={Boolean(monitor.risk?.is_simulated)}
        isStale={monitor.isStale}
        hasApiBaseUrl={Boolean(apiBaseUrl)}
        lastLatencyMs={monitor.lastLatencyMs}
        onOpenDemoControl={handleOpenDemoControl}
        onOpenConnectionSettings={handleOpenConnectionSettings}
      >
        {route === "overview" ? (
          <OverviewScreen
            trips={monitor.trips}
            stations={monitor.stations}
            isLoadingCatalog={monitor.isLoadingCatalog}
            catalogError={monitor.catalogError}
            hasApiBaseUrl={Boolean(apiBaseUrl)}
            onGoToJourney={() => setRoute("journey")}
            onGoToRadar={() => setRoute("radar")}
            onOpenDemoControl={handleOpenDemoControl}
            onOpenConnectionSettings={handleOpenConnectionSettings}
            onSelectTrip={(t) => {
              void monitor.selectTripById(t);
              setRoute("radar");
            }}
          />
        ) : route === "journey" ? (
          <TripSetupScreen
            isSubmitting={monitor.isSubmittingTrip}
            submitError={monitor.submitError}
            onSubmitTrip={handleSubmitTrip}
            onOpenConnectionSettings={handleOpenConnectionSettings}
            hasApiBaseUrl={Boolean(apiBaseUrl)}
            trips={monitor.trips}
            stations={monitor.stations}
            isLoadingCatalog={monitor.isLoadingCatalog}
            catalogError={monitor.catalogError}
          />
        ) : (
          <LiveFogRadarScreen
            trip={monitor.trip}
            risk={monitor.risk}
            trips={monitor.trips}
            stations={monitor.stations}
            isLoading={monitor.isLoadingRisk}
            isRefreshing={monitor.isRefreshing}
            error={monitor.radarError}
            isStale={monitor.isStale}
            lastLatencyMs={monitor.lastLatencyMs}
            secretsLoaded={monitor.secretsLoaded}
            lastRawSnapshot={monitor.lastRawSnapshot}
            previousRawSnapshot={monitor.previousRawSnapshot}
            onRefresh={() => void monitor.refreshRisk()}
            onSelectTrip={(t) => void monitor.selectTripById(t)}
            onGoToSetup={() => setRoute("journey")}
            onOpenDemoControl={handleOpenDemoControl}
            fallbackSection={
              monitor.trip && monitor.risk ? (
                <FallbackPanel
                  trip={monitor.trip}
                  risk={monitor.risk}
                  fallbacks={monitor.fallbacks}
                />
              ) : undefined
            }
          />
        )}

        {isOps ? (
          <DemoControlDrawer
            open={demoOpen}
            onOpenChange={setDemoOpen}
            activeTrip={monitor.trip}
            isSimulated={Boolean(monitor.risk?.is_simulated)}
            currentSimulatedDelay={monitor.risk?.simulated_delay_min ?? null}
            lastLatencyMs={monitor.lastLatencyMs}
            lastRawSnapshot={monitor.lastRawSnapshot}
            previousRawSnapshot={monitor.previousRawSnapshot}
            onApplySimulation={handleApplySimulation}
            onResetScenario={handleResetScenario}
          />
        ) : null}

        {isOps ? (
          <BackendSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            onSaved={(nextUrl) => setApiBaseUrl(nextUrl)}
          />
        ) : null}
      </AppShell>
    </motion.div>
  );
}

export function App() {
  return (
    <AppModeProvider>
      <AppContent />
    </AppModeProvider>
  );
}

export default App;
