import { CloudFog, Footprints } from "lucide-react";
import { SystemMessage } from "@/components/ui/system-message";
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
  onViewBackup?: () => void;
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
  onViewBackup,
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

  const sysVariant =
    nlp.tone === "critical" ? "error" : nlp.tone === "at_risk" ? "warning" : "action";

  return (
    <div className={cn("flex w-full flex-col gap-2.5", className)}>
      <SystemMessage
        variant={sysVariant}
        fill={nlp.tone !== "safe"}
        cta={
          nlp.tone === "critical" && onViewBackup
            ? { label: "View Backup", onClick: onViewBackup }
            : undefined
        }
      >
        <div className="flex flex-col gap-1.5">
          {train1Name ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-bold text-[var(--text)]">{train1Name}</span>
              {train1No ? <span className="font-mono text-[11px]">{train1No}</span> : null}
              {inFogCorridor ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)]/80 px-2 py-0.5 text-[11px]">
                  <CloudFog className="h-3 w-3 text-[var(--action)]" aria-hidden="true" />
                  <span>Fog active</span>
                </span>
              ) : null}
            </div>
          ) : null}

          <p className="text-sm leading-relaxed font-semibold text-[var(--text)]">{nlp.headline}</p>

          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <Footprints className="h-3.5 w-3.5 shrink-0 text-[var(--action)]" aria-hidden="true" />
            <span>{nlp.walkCue}</span>
          </div>
        </div>
      </SystemMessage>
    </div>
  );
}
