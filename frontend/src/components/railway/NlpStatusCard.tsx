import { AlertTriangle, CheckCircle2, CloudFog, Footprints, OctagonAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buildNlpConclusion } from "@/lib/railCopy";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface NlpStatusCardProps {
  status: RiskStatus;
  stationName: string;
  train1Name?: string;
  train1No?: string;
  inFogCorridor?: boolean;
  velocityKmh?: number | null;
  remainingBufferMins?: number | null;
  transferWalkMins?: number | null;
  className?: string;
}

export function NlpStatusCard({
  status,
  stationName,
  train1Name,
  train1No,
  inFogCorridor = false,
  velocityKmh = null,
  remainingBufferMins = null,
  transferWalkMins = null,
  className,
}: NlpStatusCardProps) {
  const nlp = buildNlpConclusion({
    status,
    stationName,
    inFogCorridor,
    velocityKmh,
    remainingBufferMins,
    transferWalkMins,
  });

  const Icon =
    nlp.tone === "critical"
      ? OctagonAlert
      : nlp.tone === "at_risk"
        ? AlertTriangle
        : CheckCircle2;

  const surfaceTone =
    nlp.tone === "critical"
      ? "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)]/60"
      : nlp.tone === "at_risk"
        ? "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)]/60"
        : "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)]/60";

  const iconColor =
    nlp.tone === "critical"
      ? "text-[var(--kr-critical)]"
      : nlp.tone === "at_risk"
        ? "text-[var(--kr-at-risk)]"
        : "text-[var(--kr-safe)]";

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-3 rounded-[14px] border p-4 transition-colors",
        surfaceTone,
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={nlp.tone}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{nlp.badgeLabel}</span>
        </Badge>

        {inFogCorridor ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)]/85 px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            <CloudFog className="h-3.5 w-3.5 text-[var(--action)]" aria-hidden="true" />
            <span>Fog corridor active</span>
          </span>
        ) : null}
      </div>

      {train1Name ? (
        <div className="text-xs font-medium text-[var(--text-muted)]">
          <span className="font-semibold text-[var(--text)]">{train1Name}</span>
          {train1No ? <span className="ml-1.5 font-mono text-[11px]">· {train1No}</span> : null}
        </div>
      ) : null}

      <p className={cn("text-sm leading-relaxed font-semibold text-[var(--text)]")}>
        {nlp.headline}
      </p>

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)]/70 pt-2.5 text-xs text-[var(--text-muted)]">
        <Footprints className={cn("h-3.5 w-3.5 shrink-0", iconColor)} aria-hidden="true" />
        <span>{nlp.walkCue}</span>
      </div>
    </div>
  );
}

