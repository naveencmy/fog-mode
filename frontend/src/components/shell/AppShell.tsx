import {
  ArrowRight,
  Compass,
  Radar,
  RotateCcw,
  Route,
  Scale,
} from "lucide-react";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Dock, DockIcon, DockItem, DockLabel } from "@/components/ui/dock";
import { MeniscusTabBar } from "@/components/ui/meniscus-liquid-tab-bar";
import { MonitoringBadge, StatusBadge } from "@/components/ui/status-badge";
import { triggerHaptic } from "@/lib/nativeBridge";
import type { RiskStatus, TripRecord } from "@/types/api";

export type AppRoute = "overview" | "journey" | "radar" | "about";

export interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onReplayIntro?: () => void;
  activeTrip: TripRecord | null;
  riskStatus: RiskStatus | null;
  isMonitoring: boolean;
  isSimulated: boolean;
  isStale: boolean;
  hasApiBaseUrl: boolean;
  lastLatencyMs?: number | null;
  onOpenDemoControl: () => void;
  onOpenConnectionSettings: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof Route }> = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "journey", label: "Journey", icon: Route },
  { id: "radar", label: "Fog Radar", icon: Radar },
  { id: "about", label: "Terms", icon: Scale },
];

export function AppShell({
  activeRoute,
  onNavigate,
  onReplayIntro,
  activeTrip,
  riskStatus,
  isMonitoring,
  isSimulated,
  isStale,
  children,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-hidden bg-[var(--page)] text-[var(--text)] transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[10px] focus:bg-[var(--action)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--action-text)]"
      >
        Skip to main content
      </a>

      {/* Single-Row Top Navigation Bar (Full-Width, Zero Sidebar, Safe-Area Top) */}
      <header className="sticky top-0 z-30 min-h-16 overflow-visible border-b border-[var(--border)] bg-[var(--page)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md md:min-h-[72px]">
        <div className="flex h-16 w-full items-center justify-between gap-3 pl-2 pr-3 md:h-[72px] md:pl-3 md:pr-6">
          {/* Left: Outer Brand Lockup + Active Corridor Chip */}
          <div className="flex min-w-0 items-center justify-start gap-4 overflow-visible whitespace-nowrap">
            <button
              type="button"
              onClick={() => onNavigate("overview")}
              className="flex shrink-0 cursor-pointer items-center overflow-visible whitespace-nowrap leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-aqua)]"
              aria-label="FogLine Overview"
            >
              <BrandLogo variant="lockup" />
            </button>

            {activeTrip ? (
              <div className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)] xl:flex">
                <span className="font-mono font-semibold tabular-telemetry">
                  {activeTrip.train_1}
                </span>
                <ArrowRight className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                <span className="font-mono font-semibold text-[var(--action)] tabular-telemetry">
                  {activeTrip.interchange_station}
                </span>
                <ArrowRight className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                <span className="font-mono font-semibold tabular-telemetry">
                  {activeTrip.train_2}
                </span>
                {riskStatus ? (
                  <span className="ml-1">
                    <StatusBadge status={riskStatus} size="sm" />
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Center (Desktop >= 768px): Magnified Dock with Icon + Visible Label */}
          <div className="hidden md:flex">
            <Dock aria-label="Workspace sections">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <DockItem
                    key={item.id}
                    active={active}
                    onClick={() => onNavigate(item.id)}
                    ariaCurrent={active ? "page" : undefined}
                    ariaLabel={item.label}
                  >
                    <DockIcon>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </DockIcon>
                    <DockLabel>{item.label}</DockLabel>
                  </DockItem>
                );
              })}
            </Dock>
          </div>

          {/* Right: Monitoring Pill + Replay Intro (Commuter-only) */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden lg:block">
              <MonitoringBadge active={isMonitoring} simulated={isSimulated} stale={isStale} />
            </div>

            {onReplayIntro ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={onReplayIntro}
                aria-label="Replay intro cinema"
                title="Replay Intro"
                className="hidden sm:inline-flex"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Full-Width Workspace Container */}
      <main
        id="main-content"
        className={
          activeRoute === "radar" && activeTrip
            ? "mx-auto w-full flex-1 px-3 pt-0 pb-[calc(128px+env(safe-area-inset-bottom))] sm:px-6 lg:max-w-none lg:px-0 lg:pt-0 lg:pb-0 lg:h-[calc(100dvh-72px)] lg:overflow-hidden"
            : "mx-auto w-full max-w-[1440px] flex-1 px-3 pt-5 pb-[calc(128px+env(safe-area-inset-bottom))] sm:px-6 md:pb-8"
        }
      >
        {children}
      </main>

      {/* Mobile Floating Liquid Meniscus Dock (< 768px) */}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-50 -translate-x-1/2 px-3 pb-[env(safe-area-inset-bottom)] md:hidden">
        <MeniscusTabBar
          theme="light"
          activeTab={activeRoute}
          onTabChange={(id) => {
            triggerHaptic("light");
            if (id === "intro") {
              onReplayIntro?.();
              return;
            }
            if (id === "radar" && activeRoute === "radar" && activeTrip) {
              window.dispatchEvent(
                new CustomEvent("fogline:sheet-snap", {
                  detail: { snap: "peek", recenter: true },
                }),
              );
              return;
            }
            onNavigate(id as AppRoute);
          }}
          tabs={[
            {
              id: "overview",
              label: "Overview",
              icon: <Compass className="h-4 w-4" aria-hidden="true" />,
            },
            {
              id: "journey",
              label: "Journey",
              icon: <Route className="h-4 w-4" aria-hidden="true" />,
            },
            {
              id: "radar",
              label: "Map",
              icon: <Radar className="h-4 w-4" aria-hidden="true" />,
            },
            {
              id: "about",
              label: "Policy",
              icon: <Scale className="h-4 w-4" aria-hidden="true" />,
            },
            ...(onReplayIntro
              ? [
                  {
                    id: "intro",
                    label: "Intro",
                    icon: <RotateCcw className="h-4 w-4" aria-hidden="true" />,
                  },
                ]
              : []),
          ]}
        />
      </div>
    </div>
  );
}
