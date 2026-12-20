import {
  ArrowRight,
  Compass,
  FlaskConical,
  Radar,
  RotateCcw,
  Route,
  Scale,
  SlidersHorizontal,
  WifiOff,
} from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import { Button } from "@/components/ui/button";
import { Dock, DockIcon, DockItem, DockLabel } from "@/components/ui/dock";
import { MonitoringBadge, StatusBadge } from "@/components/ui/status-badge";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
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
  hasApiBaseUrl,
  lastLatencyMs = null,
  onOpenDemoControl,
  onOpenConnectionSettings,
  children,
}: AppShellProps) {
  const { mode, setMode, isOps } = useAppMode();

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-hidden bg-[var(--page)] text-[var(--text)] transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[10px] focus:bg-[var(--action)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--action-text)]"
      >
        Skip to main content
      </a>

      {/* Single-Row Top Navigation Bar (Full-Width, Zero Sidebar) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--page)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Left: Brand Mark + Active Corridor Chip */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("overview")}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-[10px] px-1 py-0.5 text-left transition-colors hover:bg-[var(--surface-mist)]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              aria-label="Kernelraise Overview"
            >
              <BrandMark className="h-8 w-8 shrink-0" />
              <div className="min-w-0">
                <div className="font-[family-name:var(--kr-font-display)] text-sm font-bold tracking-tight text-[var(--text)] sm:text-[15px]">
                  FOGLINE
                </div>
                <div className="hidden text-[10px] font-medium text-[var(--text-muted)] xl:block">
                  {isOps ? "Ops Telemetry" : "Rail Companion"}
                </div>
              </div>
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

          {/* Right: Mode Toggle + Monitoring Pill + Ops Controls + Replay Intro */}
          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label="Display mode"
              className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={mode === "commuter"}
                onClick={() => setMode("commuter")}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
                  mode === "commuter"
                    ? "bg-[var(--action)] text-[var(--action-text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]",
                )}
              >
                Commuter
              </button>
              <button
                type="button"
                aria-pressed={mode === "ops"}
                onClick={() => setMode("ops")}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]",
                  mode === "ops"
                    ? "bg-[var(--action)] text-[var(--action-text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]",
                )}
              >
                Ops / AWS
              </button>
            </div>

            <div className="hidden lg:block">
              <MonitoringBadge active={isMonitoring} simulated={isSimulated} stale={isStale} />
            </div>

            {isOps ? (
              <>
                <button
                  type="button"
                  onClick={onOpenConnectionSettings}
                  aria-label={hasApiBaseUrl ? "Configure API URL" : "API URL Unset — Configure"}
                  className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text)] sm:inline-flex"
                >
                  {hasApiBaseUrl ? (
                    <span className="h-2 w-2 rounded-full bg-[var(--kr-safe)]" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5 text-[var(--kr-at-risk)]" aria-hidden="true" />
                  )}
                  <span className="hidden xl:inline">
                    {hasApiBaseUrl ? "API Configured" : "API URL Unset"}
                  </span>
                </button>

                {typeof lastLatencyMs === "number" ? (
                  <span
                    aria-label={`API latency ${lastLatencyMs} milliseconds`}
                    className="hidden items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--text)] tabular-telemetry lg:inline-flex"
                  >
                    {lastLatencyMs} ms
                  </span>
                ) : null}

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onOpenDemoControl}
                  aria-label="Open Demo Control panel"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
                  <FlaskConical className="hidden h-3.5 w-3.5 text-[var(--text-muted)] sm:inline" aria-hidden="true" />
                  <span className="hidden sm:inline">Demo Control</span>
                </Button>
              </>
            ) : null}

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
        className="mx-auto w-full max-w-[1440px] flex-1 px-3 pt-5 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-8"
      >
        {children}
      </main>

      {/* Mobile Floating Bottom Icon-Only Dock (< 768px) */}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-40 -translate-x-1/2 pb-[env(safe-area-inset-bottom)] md:hidden">
        <Dock
          aria-label="Mobile navigation"
          className="gap-1.5 border border-[var(--border)] bg-[var(--surface)]/92 px-2 py-1.5 shadow-lg backdrop-blur-md"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <DockItem
                key={item.id}
                active={active}
                disableMagnification
                onClick={() => onNavigate(item.id)}
                ariaCurrent={active ? "page" : undefined}
                ariaLabel={item.label}
                className="h-11 w-11 px-0 py-0"
              >
                <DockIcon>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </DockIcon>
                <DockLabel tooltipOnly>{item.label}</DockLabel>
              </DockItem>
            );
          })}
          {onReplayIntro ? (
            <DockItem
              disableMagnification
              onClick={onReplayIntro}
              ariaLabel="Replay Intro"
              className="h-11 w-11 px-0 py-0"
            >
              <DockIcon>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </DockIcon>
              <DockLabel tooltipOnly>Replay Intro</DockLabel>
            </DockItem>
          ) : null}
        </Dock>
      </div>
    </div>
  );
}
