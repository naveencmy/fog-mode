import { ArrowRight, Compass, FlaskConical, Radar, Route, SlidersHorizontal, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import { Button } from "@/components/ui/button";
import { MonitoringBadge, StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { RiskStatus, TripRecord } from "@/types/api";

export type AppRoute = "overview" | "journey" | "radar";

export interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  activeTrip: TripRecord | null;
  riskStatus: RiskStatus | null;
  isMonitoring: boolean;
  isSimulated: boolean;
  isStale: boolean;
  hasApiBaseUrl: boolean;
  onOpenDemoControl: () => void;
  onOpenConnectionSettings: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof Route }> = [
  { id: "overview", label: "Overview", icon: Compass },
  { id: "journey", label: "Journey", icon: Route },
  { id: "radar", label: "Fog Radar", icon: Radar },
];

export function AppShell({
  activeRoute,
  onNavigate,
  activeTrip,
  riskStatus,
  isMonitoring,
  isSimulated,
  isStale,
  hasApiBaseUrl,
  onOpenDemoControl,
  onOpenConnectionSettings,
  children,
}: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[8px] focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-foreground"
      >
        Skip to main content
      </a>

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Desktop Rail Sidebar */}
        <aside
          aria-label="Primary navigation"
          className="hidden w-64 shrink-0 flex-col justify-between border-r border-border bg-card p-4 lg:flex"
        >
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3 px-2 py-1">
              <BrandMark className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="font-[family-name:var(--kr-font-display)] text-base font-bold tracking-tight text-foreground">
                  Kernelraise
                </div>
                <div className="font-mono text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
                  Rail Dispatch Intel
                </div>
              </div>
            </div>

            <nav className="flex flex-col gap-1.5" aria-label="Workspace sections">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-[8px] px-3.5 text-sm font-medium transition-colors",
                      active
                        ? "border-2 border-foreground/75 bg-secondary text-foreground"
                        : "border border-transparent text-muted-foreground hover:bg-secondary/65 hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn("h-4 w-4", active ? "text-accent" : "text-muted-foreground")}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Current journey indicator card in rail */}
            <div className="rounded-[10px] border-2 border-foreground/60 bg-secondary p-3.5">
              <div className="font-mono text-[10px] font-bold tracking-[0.18em] text-muted-foreground uppercase">
                Active Corridor
              </div>
              {activeTrip ? (
                <div className="mt-2 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-foreground tabular-telemetry">
                    <span>{activeTrip.train_1}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{activeTrip.interchange_station}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{activeTrip.train_2}</span>
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground tabular-telemetry">
                    ID: {activeTrip.trip_id}
                  </div>
                  {riskStatus ? (
                    <div className="pt-1">
                      <StatusBadge status={riskStatus} size="sm" />
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Configure a multi-leg trip to begin connection monitoring.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onOpenConnectionSettings}
              className="flex items-center justify-between rounded-[8px] border border-border bg-background/70 px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-input hover:text-foreground"
            >
              <span className="flex items-center gap-2">
                {hasApiBaseUrl ? (
                  <span className="h-2 w-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                )}
                <span>{hasApiBaseUrl ? "Backend Configured" : "API URL Unset"}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-ring">Configure</span>
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex items-center gap-2.5 lg:hidden">
                  <BrandMark className="h-8 w-8 shrink-0" />
                  <span className="font-[family-name:var(--kr-font-display)] text-sm font-bold tracking-tight text-foreground">
                    Kernelraise
                  </span>
                </div>

                {activeTrip ? (
                  <div className="hidden items-center gap-2 rounded-full border border-border bg-secondary px-3 py-1 font-mono text-xs text-foreground tabular-telemetry sm:flex">
                    <span className="text-muted-foreground">LEG:</span>
                    <span className="font-bold">{activeTrip.train_1}</span>
                    <ArrowRight className="h-3 w-3 text-accent" aria-hidden="true" />
                    <span className="font-bold text-primary">{activeTrip.interchange_station}</span>
                    <ArrowRight className="h-3 w-3 text-accent" aria-hidden="true" />
                    <span className="font-bold">{activeTrip.train_2}</span>
                  </div>
                ) : (
                  <div className="hidden font-mono text-xs text-muted-foreground sm:block">
                    NO ACTIVE MONITORED CONNECTION
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
                <MonitoringBadge
                  active={isMonitoring}
                  simulated={isSimulated}
                  stale={isStale}
                />

                {!hasApiBaseUrl ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onOpenConnectionSettings}
                    className="lg:hidden"
                    aria-label="Configure backend API URL"
                  >
                    <WifiOff className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                    <span className="hidden sm:inline">API</span>
                  </Button>
                ) : null}

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onOpenDemoControl}
                  aria-label="Open Demo Control panel"
                  className="border-input"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <FlaskConical className="hidden h-3.5 w-3.5 text-muted-foreground sm:inline" aria-hidden="true" />
                  <span>Demo Control</span>
                </Button>
              </div>
            </div>

            <nav
              aria-label="Mobile navigation"
              className="flex items-center gap-2 border-t border-border bg-card px-4 py-2 lg:hidden"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[8px] px-3 text-xs font-semibold transition-colors",
                      active
                        ? "border border-foreground/70 bg-secondary text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn("h-3.5 w-3.5", active ? "text-accent" : "text-muted-foreground")}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </header>

          <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
