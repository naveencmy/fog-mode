import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  OctagonAlert,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { OrderTracking, type OrderTrackingStep } from "@/components/ui/order-tracking";
import { SystemMessage } from "@/components/ui/system-message";
import { buildNlpConclusion } from "@/lib/railCopy";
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
  updatedLabel?: string;
  children?: ReactNode;
}

export function TransferCheckpointScrubber({
  train1Name,
  train1No,
  train2Name,
  train2No,
  stationName,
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
  updatedLabel,
  children,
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

  const orderSteps: OrderTrackingStep[] = useMemo(() => {
    const steps: OrderTrackingStep[] = [
      {
        name: train1Name,
        timestamp: `${train1No}${arrivalTime ? ` · Arrives ${arrivalTime}` : ""}${platform1 ? ` · ${platform1}` : ""}`,
        isCompleted: true,
      },
      {
        name: `${stationName} Transfer`,
        timestamp: projected.nlp.walkCue,
        isCompleted: projected.nlp.tone === "safe",
        isCurrent: true,
        tone: projected.nlp.tone,
      },
      {
        name: train2Name,
        timestamp: `${train2No}${departureTime ? ` · Departs ${departureTime}` : ""}${platform2 ? ` · ${platform2}` : ""}`,
        isCompleted: projected.nlp.tone === "safe",
      },
    ];
    if ((projected.nlp.tone === "at_risk" || projected.nlp.tone === "critical") && fallbackTrainName) {
      steps.push({
        name: `Backup: ${fallbackTrainName}`,
        timestamp: `Ready at ${stationName}`,
        isCompleted: false,
      });
    }
    return steps;
  }, [
    train1Name,
    train1No,
    arrivalTime,
    platform1,
    stationName,
    train2Name,
    train2No,
    departureTime,
    platform2,
    projected.nlp.walkCue,
    projected.nlp.tone,
    fallbackTrainName,
  ]);

  return (
    <section
      aria-label="Unified transfer cockpit"
      className="flex w-full flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white/80 shadow-xl backdrop-blur-md lg:h-full"
    >
      {/* Sticky Header: Active Journey Status & Live Timestamp */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-white/90 px-4 py-3 backdrop-blur-md">
        <div className="min-w-0">
          <h2 className="truncate font-[family-name:var(--kr-font-display)] text-sm font-bold text-slate-900 sm:text-base">
            Transfer Checkpoint Timeline
          </h2>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="truncate">{updatedLabel ?? "Live telemetry synced"}</span>
          </div>
        </div>
        <motion.div
          key={projected.nlp.badgeLabel}
          initial={{ opacity: 0.7, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.18 }}
          className="shrink-0"
        >
          <Badge tone={projected.nlp.tone}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{projected.nlp.badgeLabel}</span>
          </Badge>
        </motion.div>
      </header>

      {/* Independent Internal Scroller on Desktop, natural flow inside mobile sheet */}
      <div className="space-y-4 px-4 py-4 pr-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {/* Section 1: Panic-proof vertical OrderTracking timeline */}
        <div className="rounded-2xl border border-slate-100 bg-[var(--surface-mist)]/35 p-3.5">
          <OrderTracking steps={orderSteps} />
        </div>

        {/* Section 2: Predictive Fog Forecast Scrubber */}
        <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="fog-scenario-scrubber"
              className="text-xs font-semibold text-slate-800"
            >
              What happens if fog gets worse?
            </label>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#005B7F]">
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
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onChange={(e) => setFogScenarioPct(Number(e.target.value))}
            className="h-3 w-full touch-pan-y cursor-pointer accent-[#00B4D8] [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6"
          />

          <div className="flex justify-between gap-2 text-[11px] text-slate-500">
            <span className="whitespace-nowrap">Live conditions right now</span>
            <span className="whitespace-nowrap">+1 hr fog</span>
            <span className="whitespace-nowrap">Severe delay</span>
          </div>

          <motion.div
            key={`${projected.nlp.tone}-${projected.nlp.headline}`}
            initial={{ opacity: 0.75 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
          >
            <SystemMessage
              variant={
                projected.nlp.tone === "critical"
                  ? "error"
                  : projected.nlp.tone === "at_risk"
                    ? "warning"
                    : "action"
              }
              fill={projected.nlp.tone !== "safe"}
            >
              <p className="text-sm font-semibold text-slate-900">{projected.nlp.headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {projected.nlp.action}
              </p>
            </SystemMessage>
          </motion.div>
        </div>

        {/* Section 3: Consolidated Standby Recovery & Q&A */}
        {children ? (
          <div className="flex flex-col gap-4 border-t border-slate-100 pt-4">{children}</div>
        ) : null}
      </div>
    </section>
  );
}

