import {
  AlertTriangle,
  CheckCircle2,
  CloudFog,
  Footprints,
  OctagonAlert,
  TrainFront,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildNlpConclusion } from "@/lib/railCopy";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface TransferCheckpointScrubberProps {
  train1Name: string;
  train1No: string;
  train2Name: string;
  train2No: string;
  stationName: string;
  stationCode: string;
  arrivalTime?: string | null;
  departureTime?: string | null;
  platform1?: string | null;
  platform2?: string | null;
  baseStatus: RiskStatus;
  baseBufferMins: number;
  transferWalkMins: number;
  inFogCorridor: boolean;
  velocityKmh?: number | null;
  fallbackTrainName?: string | null;
}

export function TransferCheckpointScrubber({
  train1Name,
  train1No,
  train2Name,
  train2No,
  stationName,
  stationCode,
  arrivalTime,
  departureTime,
  platform1,
  platform2,
  baseStatus,
  baseBufferMins,
  transferWalkMins,
  inFogCorridor,
  velocityKmh = null,
  fallbackTrainName = null,
}: TransferCheckpointScrubberProps) {
  // 0 = Live right now, 100 = Heavy fog / +1 hr projection
  const [fogScenarioPct, setFogScenarioPct] = useState(0);

  const projected = useMemo(() => {
    const extraFogPenaltyMins = Math.round((fogScenarioPct / 100) * 28);
    const projectedBuffer = baseBufferMins - extraFogPenaltyMins;
    let status: RiskStatus = baseStatus;
    if (fogScenarioPct > 0) {
      if (projectedBuffer < 0) status = "CRITICAL";
      else if (projectedBuffer <= 12) status = "AT_RISK";
      else status = "SAFE";
    }
    const effectiveFog = inFogCorridor || fogScenarioPct >= 35;
    const nlp = buildNlpConclusion({
      status,
      stationName,
      inFogCorridor: effectiveFog,
      velocityKmh:
        typeof velocityKmh === "number"
          ? Math.max(18, Math.round(velocityKmh - (fogScenarioPct / 100) * 24))
          : null,
      remainingBufferMins: projectedBuffer,
      transferWalkMins,
      fallbackTrainName,
    });
    return { status, effectiveFog, nlp };
  }, [
    fogScenarioPct,
    baseBufferMins,
    baseStatus,
    inFogCorridor,
    stationName,
    velocityKmh,
    transferWalkMins,
    fallbackTrainName,
  ]);

  const StatusIcon =
    projected.nlp.tone === "critical"
      ? OctagonAlert
      : projected.nlp.tone === "at_risk"
        ? AlertTriangle
        : CheckCircle2;

  const scenarioLabel =
    fogScenarioPct === 0
      ? "Live conditions right now"
      : fogScenarioPct <= 40
        ? "If mist thickens slightly"
        : fogScenarioPct <= 75
          ? "In 1 hour if fog slows traffic"
          : "Severe winter fog scenario";

  return (
    <Card className="w-full overflow-hidden border-[var(--border)] bg-[var(--surface)] shadow-[var(--kr-shadow-card)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base sm:text-lg">Transfer Checkpoint Scrubber</CardTitle>
            <CardDescription>
              Follow each step of your changeover — slide below to preview worsening fog
            </CardDescription>
          </div>
          <Badge tone={projected.nlp.tone}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{projected.nlp.badgeLabel}</span>
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {/* Horizontal (desktop) / Vertical (mobile) 3-Checkpoint Journey */}
        <div className="flex flex-col items-stretch gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface-mist)]/45 p-4 md:flex-row md:items-center md:gap-2">
          {/* Checkpoint 1: Inbound Train */}
          <div className="flex min-w-0 flex-1 items-start gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border",
                projected.effectiveFog
                  ? "border-[var(--accent)] bg-[var(--surface-mist)] text-[var(--action)] shadow-[0_0_12px_rgba(74,201,213,0.45)]"
                  : "border-[var(--border)] bg-[var(--surface-mist)] text-[var(--action)]",
              )}
            >
              {projected.effectiveFog ? (
                <CloudFog className="h-4 w-4 motion-safe:animate-pulse" aria-hidden="true" />
              ) : (
                <TrainFront className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Arriving Train
              </div>
              <div className="mt-0.5 truncate text-sm font-bold text-[var(--text)]">
                {train1Name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span className="font-mono text-[11px]">{train1No}</span>
                {arrivalTime ? <span className="font-mono">· Arrives {arrivalTime}</span> : null}
                {platform1 ? <span>· {platform1}</span> : null}
              </div>
            </div>
          </div>

          {/* Connector */}
          <div className="mx-auto h-5 w-px bg-[var(--border)] md:h-px md:w-6 md:shrink-0" aria-hidden="true" />

          {/* Checkpoint 2: Transfer Junction */}
          <div className="flex min-w-0 flex-1 items-start gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border",
                projected.nlp.tone === "critical"
                  ? "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] text-[var(--kr-critical)]"
                  : projected.nlp.tone === "at_risk"
                    ? "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)] text-[var(--kr-at-risk)]"
                    : "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)] text-[var(--kr-safe)]",
              )}
            >
              <Footprints className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Transfer Junction
              </div>
              <div className="mt-0.5 truncate text-sm font-bold text-[var(--text)]">
                {stationName}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono text-[11px] text-[var(--text-muted)]">{stationCode}</span>
                <span className="font-semibold text-[var(--action)]">· {projected.nlp.walkCue}</span>
              </div>
            </div>
          </div>

          {/* Connector */}
          <div className="mx-auto h-5 w-px bg-[var(--border)] md:h-px md:w-6 md:shrink-0" aria-hidden="true" />

          {/* Checkpoint 3: Connecting Train */}
          <div className="flex min-w-0 flex-1 items-start gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-mist)] text-[var(--action)]">
              <TrainFront className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Connecting Train
              </div>
              <div className="mt-0.5 truncate text-sm font-bold text-[var(--text)]">
                {train2Name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span className="font-mono text-[11px]">{train2No}</span>
                {departureTime ? <span className="font-mono">· Departs {departureTime}</span> : null}
                {platform2 ? <span>· {platform2}</span> : null}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Fog Forecast Scrubber */}
        <div className="flex flex-col gap-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="fog-scenario-scrubber"
              className="text-xs font-semibold text-[var(--text)]"
            >
              What happens if fog gets worse?
            </label>
            <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--action)]">
              {scenarioLabel}
            </span>
          </div>

          <input
            id="fog-scenario-scrubber"
            type="range"
            min={0}
            max={100}
            step={5}
            value={fogScenarioPct}
            onChange={(e) => setFogScenarioPct(Number(e.target.value))}
            className="h-2.5 w-full cursor-pointer accent-[var(--action)] [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6"
          />

          <div className="flex justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="whitespace-nowrap">Now</span>
            <span className="whitespace-nowrap">+1 hr fog</span>
            <span className="whitespace-nowrap">Severe delay</span>
          </div>

          <div className="mt-1 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
            <p className="text-sm font-semibold text-[var(--text)]">{projected.nlp.headline}</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
              {projected.nlp.action}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

