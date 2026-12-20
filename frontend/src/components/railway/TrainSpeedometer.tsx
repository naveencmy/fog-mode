import { motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface TrainSpeedometerProps {
  velocityKmh: number | null;
  status?: RiskStatus;
  maxKmh?: number;
  fogThresholdKmh?: number;
  label?: string;
  className?: string;
}

const CX = 110;
const CY = 98;
const R = 72;
const START_DEG = -210;
const END_DEG = 30;
const TOTAL_DEG = END_DEG - START_DEG; // 240 deg symmetric arc

function polarToCartesian(deg: number, radius: number) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.round((CX + radius * Math.cos(rad)) * 100) / 100,
    y: Math.round((CY + radius * Math.sin(rad)) * 100) / 100,
  };
}

function arcPath(startDeg: number, endDeg: number, radius: number) {
  const start = polarToCartesian(startDeg, radius);
  const end = polarToCartesian(endDeg, radius);
  const largeArc = endDeg - startDeg <= 180 ? 0 : 1;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

const MAJOR_MARKS = [0, 20, 40, 60, 80, 100, 120, 140, 160];

/**
 * Locomotive Cab Speedometer dial.
 * Needle endpoints are computed mathematically around the exact center hub (CX, CY)
 * so the needle remains pinned to the pivot across all browsers and viewports.
 */
export function TrainSpeedometer({
  velocityKmh,
  status,
  maxKmh = 160,
  fogThresholdKmh = 55,
  label = "Locomotive Speedometer",
  className,
}: TrainSpeedometerProps) {
  const reduce = useReducedMotion() ?? false;
  const hasVelocity = typeof velocityKmh === "number" && Number.isFinite(velocityKmh);
  const clamped = hasVelocity ? Math.min(Math.max(velocityKmh, 0), maxKmh) : 0;
  const targetDeg = START_DEG + (clamped / maxKmh) * TOTAL_DEG;
  const fogEndDeg = START_DEG + (Math.min(fogThresholdKmh, maxKmh) / maxKmh) * TOTAL_DEG;

  const animatedDeg = useSpring(targetDeg, { stiffness: 180, damping: 24, mass: 0.7 });

  useEffect(() => {
    if (reduce) {
      animatedDeg.jump(targetDeg);
    } else {
      animatedDeg.set(targetDeg);
    }
  }, [targetDeg, reduce, animatedDeg]);

  const tipX = useTransform(animatedDeg, (deg) => polarToCartesian(deg, R - 13).x);
  const tipY = useTransform(animatedDeg, (deg) => polarToCartesian(deg, R - 13).y);
  const tailX = useTransform(animatedDeg, (deg) => polarToCartesian(deg + 180, 11).x);
  const tailY = useTransform(animatedDeg, (deg) => polarToCartesian(deg + 180, 11).y);

  const arcColor =
    status === "CRITICAL"
      ? "var(--kr-critical)"
      : status === "AT_RISK" || (hasVelocity && clamped <= fogThresholdKmh)
        ? "var(--kr-at-risk)"
        : "var(--accent)";

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={maxKmh}
      aria-valuenow={hasVelocity ? Math.round(clamped) : undefined}
      aria-valuetext={hasVelocity ? `${Math.round(clamped)} kilometers per hour` : "Velocity not supplied"}
      className={cn("flex w-full max-w-full flex-col items-center justify-center overflow-hidden", className)}
    >
      <div className="relative mx-auto flex w-full max-w-[240px] flex-col items-center justify-center">
        <svg viewBox="0 0 220 144" className="block h-auto w-full max-w-[240px] overflow-visible" aria-hidden="true">
          {/* Base dial arc */}
          <path
            d={arcPath(START_DEG, END_DEG, R)}
            fill="none"
            stroke="var(--border)"
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Fog caution speed band (0 - 55 km/h) */}
          <path
            d={arcPath(START_DEG, fogEndDeg, R)}
            fill="none"
            stroke="var(--kr-at-risk)"
            strokeOpacity="0.25"
            strokeWidth="10"
            strokeLinecap="round"
          />

          {/* Active speed sweep */}
          {hasVelocity && clamped > 0 ? (
            <path
              d={arcPath(START_DEG, targetDeg, R)}
              fill="none"
              stroke={arcColor}
              strokeWidth="10"
              strokeLinecap="round"
            />
          ) : null}

          {/* Scale ticks & numerals */}
          {MAJOR_MARKS.map((kmh) => {
            const deg = START_DEG + (kmh / maxKmh) * TOTAL_DEG;
            const inner = polarToCartesian(deg, R - 13);
            const outer = polarToCartesian(deg, R - 6);
            const textPt = polarToCartesian(deg, R - 24);
            return (
              <g key={kmh}>
                <line
                  x1={inner.x}
                  y1={inner.y}
                  x2={outer.x}
                  y2={outer.y}
                  stroke="var(--text-muted)"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <text
                  x={textPt.x}
                  y={textPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--text-muted)"
                  fontSize="8.5"
                  fontWeight="600"
                  style={{ fontFamily: "var(--kr-font-mono)", fontVariantNumeric: "tabular-nums" }}
                >
                  {kmh}
                </text>
              </g>
            );
          })}

          {/* Pinned center-hub locomotive needle */}
          <motion.line
            x1={tailX}
            y1={tailY}
            x2={tipX}
            y2={tipY}
            stroke={hasVelocity ? "var(--text)" : "var(--text-muted)"}
            strokeWidth="2.75"
            strokeLinecap="round"
          />

          {/* Center hub */}
          <circle cx={CX} cy={CY} r="7" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.25" />
          <circle cx={CX} cy={CY} r="2.2" fill="var(--text)" />
        </svg>

        {/* Digital Cab Odometer neatly below dial */}
        <div className="mt-1 flex flex-col items-center text-center">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-1.5">
            <span className="font-mono text-2xl font-bold text-[var(--text)] tabular-telemetry">
              {hasVelocity ? Math.round(clamped) : "—"}
            </span>
            <span className="ml-1.5 font-mono text-xs font-medium text-[var(--text-muted)] tabular-telemetry">
              km/h
            </span>
          </div>
          <span className="mt-1.5 text-xs font-medium text-[var(--text-muted)]">
            {hasVelocity && clamped <= fogThresholdKmh
              ? "Fog-restricted corridor speed"
              : hasVelocity
                ? "Normal line speed"
                : "Awaiting telemetry"}
          </span>
        </div>
      </div>
    </div>
  );
}
