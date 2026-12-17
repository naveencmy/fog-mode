import { AlertTriangle, CheckCircle2, OctagonAlert, Radio } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface StatusBadgeProps {
  status: RiskStatus;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const STATUS_META: Record<
  RiskStatus,
  {
    label: string;
    container: string;
    Icon: typeof CheckCircle2;
  }
> = {
  SAFE: {
    label: "SAFE",
    container: "bg-[#16A34A]/16 text-[#86efac] border-[#16A34A]/45",
    Icon: CheckCircle2,
  },
  AT_RISK: {
    label: "AT RISK",
    container: "bg-[#D97706]/18 text-[#fcd34d] border-[#D97706]/50",
    Icon: AlertTriangle,
  },
  CRITICAL: {
    label: "CRITICAL",
    container: "bg-[#ff6369]/18 text-[#ffb3b6] border-[#ff6369]/55",
    Icon: OctagonAlert,
  },
};

const SIZE_STYLES = {
  sm: "px-2.5 py-0.5 text-[11px] gap-1.5",
  md: "px-3 py-1 text-xs gap-1.5",
  lg: "px-3.5 py-1.5 text-sm gap-2",
};

export function StatusBadge({ status, size = "md", className }: StatusBadgeProps) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;

  return (
    <span
      role="status"
      aria-label={`Connection status: ${meta.label}`}
      className={cn(
        "inline-flex items-center rounded-full border font-mono font-bold tracking-wider uppercase",
        meta.container,
        SIZE_STYLES[size],
        className,
      )}
    >
      <Icon className={cn(size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5")} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export interface MonitoringBadgeProps {
  active: boolean;
  stale?: boolean;
  simulated?: boolean;
  className?: string;
}

export function MonitoringBadge({
  active,
  stale = false,
  simulated = false,
  className,
}: MonitoringBadgeProps) {
  if (stale) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/45 bg-[#D97706]/16 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#fcd34d]",
          className,
        )}
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>STALE TELEMETRY</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold",
        active
          ? "border-accent/50 bg-accent/15 text-[#ffb8a6]"
          : "border-border bg-secondary text-muted-foreground",
        className,
      )}
    >
      <Radio
        className={cn("h-3.5 w-3.5", active && "motion-safe:animate-pulse text-ring")}
        aria-hidden="true"
      />
      <span>{active ? (simulated ? "LIVE (SIMULATED)" : "MONITORING ACTIVE") : "STANDBY"}</span>
    </span>
  );
}
