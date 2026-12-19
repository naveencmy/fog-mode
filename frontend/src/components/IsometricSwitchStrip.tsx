import { motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

const LazyLocomotiveCanvas = lazy(() => import("@/components/three/LocomotiveCanvas"));

export interface IsometricSwitchStripProps {
  train1: string;
  train2: string;
  station: string;
  status: RiskStatus;
  fogVelocityKmh?: number | null;
  transferMinutes?: number | null;
  transferType?: "same-station" | "cross-terminal";
  fromStationCode?: string | null;
  toStationCode?: string | null;
  transferDistanceKm?: number | null;
  className?: string;
}

const COS30 = 0.866;
const SIN30 = 0.5;
const OX = 360;
const OY = 88;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS30) * 10) / 10,
    Math.round((OY + (x + y) * SIN30 - z) * 10) / 10,
  ];
}

function pts(coords: Array<[number, number, number]>): string {
  return coords.map(([x, y, z]) => iso(x, y, z).join(",")).join(" ");
}

const ASPECT_META: Record<RiskStatus, { color: string; label: string }> = {
  SAFE: { color: "#10b981", label: "Clear aspect" },
  AT_RISK: { color: "#f59e0b", label: "Caution aspect" },
  CRITICAL: { color: "#ef4444", label: "Hold / fallback" },
};

export function IsometricSwitchStrip({
  train1,
  train2,
  station,
  status,
  fogVelocityKmh = null,
  transferMinutes = null,
  transferType = "same-station",
  fromStationCode = null,
  toStationCode = null,
  transferDistanceKm = null,
  className,
}: IsometricSwitchStripProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [pulseSeq, setPulseSeq] = useState(0);

  const aspect = ASPECT_META[status];
  const accent = isOps ? "#7DDDD6" : "#00658C";
  const signal = isOps ? "#22d3ee" : "#14B8C4";
  const railColor = isOps ? "#5EA5B8" : "#4E6B7A";
  const ballastTop = isOps ? "#0D2B36" : "#CBDDE3";
  const sleeperColor = isOps ? "#1D4452" : "#8FA9B5";

  const [sw1x, sw1y] = iso(-55, -24, 4);
  const [sw2x, sw2y] = iso(65, 28, 4);
  const switchPath = `M ${sw1x} ${sw1y} C ${(sw1x + sw2x) / 2} ${sw1y}, ${(sw1x + sw2x) / 2} ${sw2y}, ${sw2x} ${sw2y}`;

  const [mx1, my1] = iso(-10, -2, 0);
  const [mx2, my2] = iso(-10, -2, 34);

  const transferBadge =
    transferType === "cross-terminal" && fromStationCode && toStationCode
      ? `${fromStationCode} → ${toStationCode} (~${(transferDistanceKm ?? 0).toFixed(1)} km)`
      : typeof transferMinutes === "number" && Number.isFinite(transferMinutes)
        ? `${station} (${Math.round(transferMinutes)}m walk)`
        : station;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Isometric switch at ${station} — click to replay telemetry pulse`}
      onClick={() => setPulseSeq((s) => s + 1)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setPulseSeq((s) => s + 1);
        }
      }}
      className={cn(
        "cursor-pointer overflow-hidden rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        className,
      )}
    >
      {/* Top concise status strip */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: aspect.color }}
            aria-hidden="true"
          />
          <span className="font-semibold text-[var(--text)]">{aspect.label}</span>
          <span className="rounded-full bg-[var(--surface-mist)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--action)]">
            Switch: {transferBadge}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
          {typeof fogVelocityKmh === "number" && Number.isFinite(fogVelocityKmh) ? (
            <span>{Math.round(fogVelocityKmh)} km/h</span>
          ) : null}
          <span className="text-[var(--action)]">Click to pulse</span>
        </div>
      </div>

      {/* 3D Locomotive Switch Canvas overlaid with crisp signal status */}
      <div className="relative h-36 w-full overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)]/45">
        <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
          <LazyLocomotiveCanvas
            progress={pulseSeq % 2 === 0 ? 0.36 : 0.68}
            speedKmh={fogVelocityKmh ?? 44}
            aspect={status === "CRITICAL" ? "danger" : status === "AT_RISK" ? "caution" : "clear"}
            className="h-full w-full"
            ariaLabel={`3D locomotive at ${station} turnout switch`}
          />
        </Suspense>
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text)] shadow-xs">
          <span>{train1}</span>
          <span className="text-[var(--action)]">→</span>
          <span>{train2}</span>
        </div>
      </div>

      {/* Wide 2:1 Isometric Switch SVG (preserves accessible svg aria-label) */}
      <svg
        viewBox="0 0 720 185"
        className="mx-auto mt-2 hidden h-auto w-full"
        role="img"
        aria-label={`Isometric turnout switch connecting ${train1} to ${train2} at ${station}`}
      >
        <defs>
          <filter id="swGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Track 1 & Track 2 parallel isometric ballast beds */}
        {[-24, 28].map((yc) => (
          <g key={yc}>
            <polygon
              points={pts([
                [-240, yc - 12, 0],
                [240, yc - 12, 0],
                [240, yc + 12, 0],
                [-240, yc + 12, 0],
              ])}
              fill={ballastTop}
            />
            {Array.from({ length: 24 }, (_, i) => -225 + i * 19).map((sx) => (
              <polygon
                key={sx}
                points={pts([
                  [sx, yc - 9, 0.5],
                  [sx + 4, yc - 9, 0.5],
                  [sx + 4, yc + 9, 0.5],
                  [sx, yc + 9, 0.5],
                ])}
                fill={sleeperColor}
              />
            ))}
            {[-5.5, 5.5].map((off) => {
              const [x1, y1] = iso(-240, yc + off, 2);
              const [x2, y2] = iso(240, yc + off, 2);
              return (
                <line
                  key={off}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={railColor}
                  strokeWidth="1.6"
                />
              );
            })}
          </g>
        ))}

        {/* Curved glowing turnout switch */}
        <path
          d={switchPath}
          fill="none"
          stroke={signal}
          strokeWidth="2.8"
          strokeDasharray="6 6"
          filter="url(#swGlow)"
        />
        {!reduceMotion ? (
          <motion.path
            key={`sw-flow-${pulseSeq}`}
            d={switchPath}
            fill="none"
            stroke={aspect.color}
            strokeWidth="3.2"
            strokeDasharray="8 10"
            initial={{ strokeDashoffset: 36, pathLength: 0 }}
            animate={{ strokeDashoffset: 0, pathLength: 1 }}
            transition={{ duration: 1.1, ease: "easeOut" }}
          />
        ) : null}

        {/* Mini Isometric T1 Locomotive gliding gently toward turnout */}
        <motion.g
          key={`t1-glide-${pulseSeq}`}
          initial={reduceMotion ? false : { x: -16, y: -9 }}
          animate={{ x: 0, y: 0 }}
          transition={{ duration: 1.1, ease: "easeOut" }}
        >
          {/* Headlight cone */}
          <motion.polygon
            points={`${iso(-100, -24, 9).join(",")} ${iso(-42, -38, 3).join(",")} ${iso(-42, -10, 3).join(",")}`}
            fill={isOps ? "#7DDDD6" : "#FDE68A"}
            animate={reduceMotion ? undefined : { opacity: [0.18, 0.36, 0.18] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          />
          <polygon
            points={pts([
              [-148, -16, 17],
              [-106, -16, 17],
              [-106, -16, 5],
              [-148, -16, 5],
            ])}
            fill={isOps ? "#124250" : "#DDF3F8"}
            stroke={accent}
            strokeWidth="1"
          />
          <polygon
            points={pts([
              [-148, -32, 17],
              [-106, -32, 17],
              [-106, -16, 17],
              [-148, -16, 17],
            ])}
            fill={isOps ? "#1D5E70" : "#FFFFFF"}
            stroke={accent}
            strokeWidth="1"
          />
          {/* Label */}
          <g transform={`translate(${iso(-127, -24, 28)[0]}, ${iso(-127, -24, 28)[1]})`}>
            <rect x={-26} y={-9} width={52} height={16} rx={8} fill={isOps ? "#092B39" : "#FFFFFF"} stroke={signal} strokeWidth="1" />
            <text x={0} y={2} textAnchor="middle" fill={isOps ? "#F0F8F8" : "#0B3547"} fontSize="8.5" fontWeight="700" style={{ fontFamily: "var(--kr-font-mono)" }}>
              {train1}
            </text>
          </g>
        </motion.g>

        {/* Mini Isometric T2 Onward Coach */}
        <g>
          <polygon
            points={pts([
              [100, 36, 17],
              [148, 36, 17],
              [148, 36, 5],
              [100, 36, 5],
            ])}
            fill={isOps ? "#103744" : "#CFE8EE"}
            stroke={accent}
            strokeWidth="1"
          />
          <polygon
            points={pts([
              [100, 20, 17],
              [148, 20, 17],
              [148, 36, 17],
              [100, 36, 17],
            ])}
            fill={isOps ? "#1A4D5E" : "#F0F9FB"}
            stroke={accent}
            strokeWidth="1"
          />
          <g transform={`translate(${iso(124, 28, 28)[0]}, ${iso(124, 28, 28)[1]})`}>
            <rect x={-26} y={-9} width={52} height={16} rx={8} fill={isOps ? "#092B39" : "#FFFFFF"} stroke={accent} strokeWidth="1" />
            <text x={0} y={2} textAnchor="middle" fill={isOps ? "#F0F8F8" : "#0B3547"} fontSize="8.5" fontWeight="700" style={{ fontFamily: "var(--kr-font-mono)" }}>
              {train2}
            </text>
          </g>
        </g>

        {/* Isometric 3-Aspect Signal Gantry */}
        <g>
          <line x1={mx1} y1={my1} x2={mx2} y2={my2} stroke={isOps ? "#6B9FA1" : "#334155"} strokeWidth="2.4" />
          <rect x={mx2 - 4.5} y={my2 - 12} width={9} height={20} rx={3.5} fill={isOps ? "#061820" : "#1E293B"} />
          <circle cx={mx2} cy={my2 - 7.5} r={2} fill={status === "CRITICAL" ? "#ef4444" : "#334155"} />
          <circle cx={mx2} cy={my2 - 2} r={2} fill={status === "AT_RISK" ? "#f59e0b" : "#334155"} />
          <circle cx={mx2} cy={my2 + 3.5} r={2} fill={status === "SAFE" ? "#10b981" : "#334155"} />
          {!reduceMotion ? (
            <motion.circle
              cx={mx2}
              cy={status === "CRITICAL" ? my2 - 7.5 : status === "AT_RISK" ? my2 - 2 : my2 + 3.5}
              r={4}
              fill="none"
              stroke={aspect.color}
              strokeWidth="1.2"
              animate={{ r: [3, 9], opacity: [0.8, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
            />
          ) : null}
        </g>
      </svg>
    </div>
  );
}

