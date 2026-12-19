import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  motion,
  useInView,
  useSpring,
  useTransform,
} from "motion/react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

const FILL = { visualDuration: 0.55, bounce: 0 };
const CX = 100;
const CY = 100;
const R = 78;
const ARC_PATH = `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;

function pointAt(percent: number, radius: number) {
  const angle = Math.PI * (1 - percent / 100);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return [round(CX + radius * Math.cos(angle)), round(CY - radius * Math.sin(angle))];
}

const TICK_PERCENTS = [0, 25, 50, 75, 100];

const STATUS_STROKE: Record<RiskStatus, string> = {
  SAFE: "var(--kr-safe)",
  AT_RISK: "var(--kr-at-risk)",
  CRITICAL: "var(--kr-critical)",
};

const STATUS_LABEL: Record<RiskStatus, string> = {
  SAFE: "Nominal",
  AT_RISK: "Elevated",
  CRITICAL: "Critical",
};

export interface RiskGaugeProps {
  status: RiskStatus;
  riskScore?: number | null;
  label?: string;
  qualitativeSubtitle?: string;
  threshold?: number;
  className?: string;
}

export function RiskGauge({
  status,
  riskScore,
  label = "Connection Risk Index",
  qualitativeSubtitle = "Connection risk band",
  threshold = 70,
  className,
}: RiskGaugeProps) {
  const reduceMotion = usePrefersReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef, { once: true });

  const hasScore = typeof riskScore === "number" && Number.isFinite(riskScore);
  const qualitativeTarget = status === "SAFE" ? 20 : status === "AT_RISK" ? 58 : 95;
  const clamped = Math.round(
    Math.min(Math.max(hasScore ? riskScore : qualitativeTarget, 0), 100),
  );

  const progress = useSpring(0, FILL);
  const shown = useTransform(progress, (v) => Math.round(v));
  const pathLength = useTransform(progress, (v) => Math.min(1, Math.max(0, v / 100)));

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion) progress.jump(clamped);
    else progress.set(clamped);
  }, [clamped, inView, reduceMotion, progress]);

  const [tx1, ty1] = pointAt(threshold, R - 8);
  const [tx2, ty2] = pointAt(threshold, R + 8);

  return (
    <div
      ref={rootRef}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={hasScore ? clamped : undefined}
      aria-valuetext={hasScore ? `${clamped} out of 100, ${STATUS_LABEL[status]}` : STATUS_LABEL[status]}
      className={cn("flex w-full max-w-[260px] flex-col items-center", className)}
    >
      <div className="relative w-full">
        <svg viewBox="0 0 200 114" className="block w-full overflow-visible" fill="none" aria-hidden="true">
          {/* Outer subtle scale ticks */}
          {TICK_PERCENTS.map((p) => {
            const [x1, y1] = pointAt(p, R + 9);
            const [x2, y2] = pointAt(p, R + 13);
            return (
              <line
                key={p}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="var(--border)"
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            );
          })}

          {/* Track arc */}
          <path
            d={ARC_PATH}
            stroke="var(--border)"
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
          />

          {/* Semantic progress arc */}
          <motion.path
            d={ARC_PATH}
            stroke={STATUS_STROKE[status]}
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
            style={{ pathLength }}
          />

          {/* Critical threshold marker */}
          <line
            x1={tx1}
            y1={ty1}
            x2={tx2}
            y2={ty2}
            stroke="var(--text-muted)"
            strokeOpacity={0.55}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </svg>

        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-1 flex flex-col items-center justify-end"
        >
          {hasScore ? (
            <div className="flex items-baseline text-4xl font-semibold tracking-tight text-[var(--text)] tabular-telemetry sm:text-[42px]">
              <motion.span>{shown}</motion.span>
              <span className="ml-1 text-sm font-medium text-[var(--text-muted)]">/100</span>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center">
              <span className="text-lg font-bold tracking-tight text-[var(--text)]">
                {STATUS_LABEL[status]}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">{qualitativeSubtitle}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-xs text-[var(--text-muted)]">
        <span>{label}</span>
        {!hasScore ? (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)]">
            Qualitative
          </span>
        ) : null}
      </div>
    </div>
  );
}
