import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { getApiBaseUrl } from "@/api/client";
import { BrandSplashLoader } from "@/components/BrandSplashLoader";
import { DemoControlDrawer } from "@/components/demo/DemoControlDrawer";
import { FallbackPanel } from "@/components/fallback/FallbackPanel";
import { AppShell, type AppRoute } from "@/components/shell/AppShell";
import { BackendSettingsDialog } from "@/components/shell/BackendSettingsDialog";
import MetroHero from "@/components/ui/scroll-locked-video-hero";
import { AppModeProvider, useAppMode } from "@/context/AppModeContext";
import { useKernelraiseMonitor } from "@/hooks/useKernelraiseMonitor";
import type { CreateTripPayload, SimulateDelayPayload } from "@/types/api";

const OverviewScreen = lazy(() =>
  import("@/components/overview/OverviewScreen").then((m) => ({
    default: m.OverviewScreen,
  })),
);
const LiveFogRadarScreen = lazy(() =>
  import("@/components/radar/LiveFogRadarScreen").then((m) => ({
    default: m.LiveFogRadarScreen,
  })),
);
const TripSetupScreen = lazy(() =>
  import("@/components/trip/TripSetupScreen").then((m) => ({
    default: m.TripSetupScreen,
  })),
);
const AboutAndTermsScreen = lazy(() =>
  import("@/components/legal/AboutAndTermsScreen").then((m) => ({
    default: m.AboutAndTermsScreen,
  })),
);

const INTRO_DISMISSED_KEY = "fogline_intro_dismissed_v1";
const ACTIVE_ROUTE_KEY = "fogline_active_route_v1";

function readStoredRoute(): AppRoute {
  if (typeof window === "undefined") return "overview";
  try {
    const saved = window.sessionStorage.getItem(ACTIVE_ROUTE_KEY);
    if (saved === "overview" || saved === "journey" || saved === "radar" || saved === "about") {
      return saved;
    }
  } catch {
    // Ignore storage errors.
  }
  return "overview";
}

function readStoredShowIntro(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(INTRO_DISMISSED_KEY) !== "true";
  } catch {
    return true;
  }
}

function AppContent() {
  const [showIntro, setShowIntro] = useState<boolean>(readStoredShowIntro);
  const [introRunId, setIntroRunId] = useState(0);
  const [route, setRoute] = useState<AppRoute>(readStoredRoute);
  const [demoOpen, setDemoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState(() => getApiBaseUrl());
  const reduceMotion = useReducedMotion() ?? false;
  const { isOps } = useAppMode();

  const monitor = useKernelraiseMonitor(!showIntro && route === "radar");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(ACTIVE_ROUTE_KEY, route);
    } catch {
      // Ignore storage errors.
    }
  }, [route]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!showIntro) {
        window.localStorage.setItem(INTRO_DISMISSED_KEY, "true");
      }
    } catch {
      // Ignore storage errors.
    }
  }, [showIntro]);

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
      <AnimatePresence mode="wait">
        <motion.main
          key={`intro-${introRunId}`}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.25 }}
          style={{ WebkitOverflowScrolling: "touch" }}
          className="flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-y-auto overscroll-y-contain bg-[#060C0D] pb-[calc(env(safe-area-inset-bottom,0px)+24px)] text-[#E8F6F7]"
        >
          <MetroHero
            key={introRunId}
            title="FogLine"
            scrollHint="SCROLL TO SCRUB TRANSIT"
            tagline="Every winter rail connection, predicted before fog hits."
            onEnterDashboard={() => enterDashboard("overview")}
            onConfigureJourney={() => enterDashboard("journey")}
            onScrollComplete={() => enterDashboard("overview")}
          />
        </motion.main>
      </AnimatePresence>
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
        onReplayIntro={() => {
          setIntroRunId((n) => n + 1);
          setShowIntro(true);
        }}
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
        <Suspense
          fallback={<BrandSplashLoader label="Syncing FogLine radar…" />}
        >
        {route === "overview" ? (
          <OverviewScreen
            trips={monitor.trips}
            stations={monitor.stations}
            isLoadingCatalog={monitor.isLoadingCatalog}
            catalogError={monitor.catalogError}
            onRetryCatalog={() => void monitor.refreshCatalog()}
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
        ) : route === "about" ? (
          <AboutAndTermsScreen onBack={() => setRoute("overview")} />
        ) : null}

        {(route === "radar" || monitor.trip !== null) && (
          <div className={route === "radar" ? "block h-full w-full" : "hidden"}>
            <LiveFogRadarScreen
              trip={monitor.trip}
              risk={monitor.risk}
              trips={monitor.trips}
              savedJourneys={monitor.savedJourneys}
              isLoadingCatalog={monitor.isLoadingCatalog}
              catalogError={monitor.catalogError}
              recheckingId={monitor.recheckingId}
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
              onRecheckJourney={(j) => void monitor.recheckJourney(j)}
              onRemoveJourney={monitor.removeSavedJourney}
              onShowHub={monitor.clearActiveTrip}
              onGoToSetup={() => setRoute("journey")}
              onOpenDemoControl={handleOpenDemoControl}
              onOpenAboutTerms={() => setRoute("about")}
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
          </div>
        )}
        </Suspense>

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
