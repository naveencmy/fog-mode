import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
  useTransform,
  type AnimationPlaybackControls,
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

const FILL = { visualDuration: 0.6, bounce: 0 };
const CX = 100;
const CY = 100;
const R = 84;
const TICKS = 41;
const TICK_IN = R - 8;
const TICK_OUT = R + 8;
const PEAK_IN = R - 13;
const PEAK_OUT = R + 13;
const PEAK_HOLD = 900;
const PEAK_FALL = { duration: 0.45, ease: [0.55, 0, 1, 0.45] } as const;

function pointAt(percent: number, radius: number) {
  const angle = Math.PI * (1 - percent / 100);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return [round(CX + radius * Math.cos(angle)), round(CY - radius * Math.sin(angle))];
}

const TICK_PERCENTS = Array.from({ length: TICKS }, (_, i) => (i / (TICKS - 1)) * 100);

const STATUS_SWEEP_COLOR: Record<RiskStatus, string> = {
  SAFE: "data-[lit=true]:stroke-[#16A34A]",
  AT_RISK: "data-[lit=true]:stroke-[#D97706]",
  CRITICAL: "data-[lit=true]:stroke-[#ff6369]",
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
  threshold?: number;
  className?: string;
}

export function RiskGauge({
  status,
  riskScore,
  label = "Connection Risk Index",
  threshold = 70,
  className,
}: RiskGaugeProps) {
  const reduceMotion = usePrefersReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const tickRefs = useRef<(SVGLineElement | null)[]>([]);
  const lit = useRef(0);
  const inView = useInView(rootRef, { once: true });

  const hasScore = typeof riskScore === "number" && Number.isFinite(riskScore);
  const qualitativeTarget = status === "SAFE" ? 20 : status === "AT_RISK" ? 58 : 95;
  const clamped = Math.round(
    Math.min(Math.max(hasScore ? riskScore : qualitativeTarget, 0), 100),
  );

  const progress = useSpring(0, FILL);
  const shown = useTransform(progress, (v) => Math.round(v));
  const peak = useMotionValue(0);
  const fall = useRef<AnimationPlaybackControls>(undefined);

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion) progress.jump(clamped);
    else progress.set(clamped);
    if (clamped >= peak.get()) return;
    const timer = setTimeout(() => {
      fall.current?.stop();
      if (reduceMotion) peak.jump(clamped);
      else fall.current = animate(peak, clamped, PEAK_FALL);
    }, PEAK_HOLD);
    return () => clearTimeout(timer);
  }, [clamped, inView, reduceMotion, progress, peak]);

  useEffect(() => () => fall.current?.stop(), []);

  useMotionValueEvent(progress, "change", (v) => {
    if (v > peak.get()) {
      fall.current?.stop();
      peak.set(v);
    }
    const count = v < 0.5 ? 0 : TICK_PERCENTS.filter((p) => p <= v + 0.5).length;
    const before = lit.current;
    if (count === before) return;
    for (let i = Math.min(count, before); i < Math.max(count, before); i++) {
      const tick = tickRefs.current[i];
      if (tick) tick.dataset.lit = String(i < count);
    }
    lit.current = count;
  });

  const peakOpacity = useTransform([peak, progress], ([p, v]: number[]) =>
    Math.min(Math.max((p - v - 1) / 3, 0), 1),
  );
  const px1 = useTransform(peak, (p) => pointAt(p, PEAK_IN)[0]);
  const py1 = useTransform(peak, (p) => pointAt(p, PEAK_IN)[1]);
  const px2 = useTransform(peak, (p) => pointAt(p, PEAK_OUT)[0]);
  const py2 = useTransform(peak, (p) => pointAt(p, PEAK_OUT)[1]);

  return (
    <div
      ref={rootRef}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={hasScore ? clamped : undefined}
      aria-valuetext={hasScore ? `${clamped} out of 100, ${STATUS_LABEL[status]}` : STATUS_LABEL[status]}
      className={cn("flex w-full max-w-[280px] flex-col items-center", className)}
    >
      <div className="relative w-full">
        <svg viewBox="0 0 200 112" className="block w-full overflow-visible" fill="none" aria-hidden="true">
          {TICK_PERCENTS.map((p, i) => {
            const [x1, y1] = pointAt(p, TICK_IN);
            const [x2, y2] = pointAt(p, TICK_OUT);
            const danger = p > threshold;
            return (
              <line
                key={i}
                ref={(el) => {
                  tickRefs.current[i] = el;
                }}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                data-lit="false"
                strokeWidth={2.5}
                strokeLinecap="round"
                className={cn(
                  "transition-[stroke] duration-150 ease-out motion-reduce:transition-none",
                  danger ? "stroke-destructive/30" : "stroke-border",
                  STATUS_SWEEP_COLOR[status],
                )}
              />
            );
          })}

          <motion.line
            x1={px1}
            y1={py1}
            x2={px2}
            y2={py2}
            style={{ opacity: peakOpacity }}
            strokeWidth={2}
            strokeLinecap="round"
            className="stroke-foreground"
          />
        </svg>

        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 flex flex-col items-center justify-end"
        >
          {hasScore ? (
            <div className="flex items-baseline text-4xl font-semibold tracking-tight text-foreground tabular-telemetry sm:text-[42px]">
              <motion.span>{shown}</motion.span>
              <span className="ml-1 text-base font-medium text-muted-foreground">/100</span>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center">
              <span className="font-mono text-lg font-bold tracking-wider text-foreground uppercase">
                {STATUS_LABEL[status]}
              </span>
              <span className="text-[11px] text-muted-foreground">Backend risk band</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {!hasScore ? (
          <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground uppercase">
            Qualitative
          </span>
        ) : null}
      </div>
    </div>
  );
}
