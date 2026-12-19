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
    container: "bg-[var(--kr-safe-bg)] text-[var(--kr-safe)] border-[var(--kr-safe-border)]",
    Icon: CheckCircle2,
  },
  AT_RISK: {
    label: "AT RISK",
    container: "bg-[var(--kr-at-risk-bg)] text-[var(--kr-at-risk)] border-[var(--kr-at-risk-border)]",
    Icon: AlertTriangle,
  },
  CRITICAL: {
    label: "CRITICAL",
    container: "bg-[var(--kr-critical-bg)] text-[var(--kr-critical)] border-[var(--kr-critical-border)]",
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
        "inline-flex items-center rounded-full border font-semibold tracking-wide uppercase",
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
          "inline-flex items-center gap-1.5 rounded-full border border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--kr-at-risk)]",
          className,
        )}
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Stale Telemetry</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        active
          ? "border-[var(--accent)]/50 bg-[var(--surface-mist)] text-[var(--text)]"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]",
        className,
      )}
    >
      <Radio
        className={cn(
          "h-3.5 w-3.5",
          active ? "text-[var(--action)] motion-safe:animate-pulse" : "text-[var(--text-muted)]",
        )}
        aria-hidden="true"
      />
      <span>{active ? (simulated ? "Live (Simulated)" : "Monitoring Active") : "Standby"}</span>
    </span>
  );
}
