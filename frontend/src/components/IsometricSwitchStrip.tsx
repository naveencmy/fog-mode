import { motion, useReducedMotion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface IsometricSwitchStripProps {
  train1: string;
  train2: string;
  station: string;
  status: RiskStatus;
  fogVelocityKmh?: number | null;
  transferMinutes?: number | null;
  fallbackTrainNo?: string | null;
  transferType?: "same-station" | "cross-terminal";
  fromStationCode?: string | null;
  toStationCode?: string | null;
  transferDistanceKm?: number | null;
  className?: string;
}

const COS = 0.866;
const SIN = 0.36;
const OX = 420;
const OY = 172;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS) * 10) / 10,
    Math.round((OY + (x + y) * SIN - z) * 10) / 10,
  ];
}

function pts(coords: Array<[number, number, number]>): string {
  return coords.map(([x, y, z]) => iso(x, y, z).join(",")).join(" ");
}

function IsoBox({
  x,
  y,
  z = 0,
  w,
  d,
  h,
  top,
  left,
  right,
  stroke,
  strokeWidth = 0.8,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  top: string;
  left: string;
  right: string;
  stroke: string;
  strokeWidth?: number;
}) {
  return (
    <g>
      <polygon
        points={pts([
          [x, y + d, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x, y + d, z],
        ])}
        fill={left}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <polygon
        points={pts([
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x + w, y, z],
        ])}
        fill={right}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <polygon
        points={pts([
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ])}
        fill={top}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </g>
  );
}

function IsoTrain({
  xHead,
  yCenter,
  isOps,
  bodyTop,
  bodyLeft,
  bodyRight,
  accent,
  label,
  coaches = 1,
  showHeadlight = false,
  reduceMotion = false,
  labelLift = 0,
  opacity = 1,
}: {
  xHead: number;
  yCenter: number;
  isOps: boolean;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  accent: string;
  label: string;
  coaches?: number;
  showHeadlight?: boolean;
  reduceMotion?: boolean;
  labelLift?: number;
  opacity?: number;
}) {
  const stroke = isOps ? "#1E5163" : "#0B3547";
  const windowFill = accent;
  const bogieColor = isOps ? "#051318" : "#1E3A47";
  const carW = 46;
  const carD = 19;
  const carH = 19;
  const gap = 5;
  const yCar = yCenter - carD / 2;

  const [lblX, lblY] = iso(xHead - carW / 2, yCenter, carH + 34 + labelLift);
  const [anchorX, anchorY] = iso(xHead - carW / 2, yCenter, carH + 10);
  const [hlX1, hlY1] = iso(xHead + 2, yCenter - 5, 11);
  const [hlX2, hlY2] = iso(xHead + 68, yCenter - 20, 4);
  const [hlX3, hlY3] = iso(xHead + 68, yCenter + 20, 4);

  return (
    <g opacity={opacity}>
      {showHeadlight ? (
        <motion.polygon
          points={`${hlX1},${hlY1} ${hlX2},${hlY2} ${hlX3},${hlY3}`}
          fill={isOps ? "#7DDDD6" : "#FDE68A"}
          animate={reduceMotion ? undefined : { opacity: [0.18, 0.38, 0.18] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
        />
      ) : null}

      {Array.from({ length: coaches }, (_, idx) => {
        const cx = xHead - (coaches - idx) * (carW + gap) - carW;
        return (
          <g key={idx}>
            <polygon
              points={pts([
                [cx + 3, yCar + 3, 4],
                [cx + carW + 3, yCar + 3, 4],
                [cx + carW + 3, yCar + carD + 3, 4],
                [cx + 3, yCar + carD + 3, 4],
              ])}
              fill={isOps ? "rgba(0,0,0,0.44)" : "rgba(11,53,71,0.14)"}
            />
            <IsoBox x={cx + 6} y={yCar + 2} z={4} w={10} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={cx + carW - 16} y={yCar + 2} z={4} w={10} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={cx} y={yCar} z={7.5} w={carW} d={carD} h={carH} top={bodyTop} left={bodyLeft} right={bodyRight} stroke={stroke} strokeWidth={0.9} />
            {[6, 16, 26, 36].map((wx) => (
              <polygon
                key={wx}
                points={pts([
                  [cx + wx, yCar + carD + 0.15, 16.5],
                  [cx + wx + 6.5, yCar + carD + 0.15, 16.5],
                  [cx + wx + 6.5, yCar + carD + 0.15, 22],
                  [cx + wx, yCar + carD + 0.15, 22],
                ])}
                fill={windowFill}
                fillOpacity={0.75}
              />
            ))}
            <polygon
              points={pts([
                [cx, yCar + carD + 0.15, 11.5],
                [cx + carW, yCar + carD + 0.15, 11.5],
                [cx + carW, yCar + carD + 0.15, 13.8],
                [cx, yCar + carD + 0.15, 13.8],
              ])}
              fill={accent}
            />
            <IsoBox x={cx + carW} y={yCar + 5} z={9.5} w={gap} d={9} h={13.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
          </g>
        );
      })}

      {/* Lead Locomotive */}
      {(() => {
        const lx = xHead - carW;
        const p1 = iso(lx + 18, yCenter, 26.5);
        const p2 = iso(lx + 26, yCenter, 34);
        const p3 = iso(lx + 10, yCenter, 34);
        const p4 = iso(lx + 18, yCenter, 39);
        return (
          <g>
            <polygon
              points={pts([
                [lx + 3, yCar + 3, 4],
                [xHead + 6, yCar + 3, 4],
                [xHead + 6, yCar + carD + 3, 4],
                [lx + 3, yCar + carD + 3, 4],
              ])}
              fill={isOps ? "rgba(0,0,0,0.48)" : "rgba(11,53,71,0.16)"}
            />
            <IsoBox x={lx + 6} y={yCar + 2} z={4} w={11} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={lx + carW - 16} y={yCar + 2} z={4} w={11} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={lx} y={yCar} z={7.5} w={carW - 6} d={carD} h={carH} top={bodyTop} left={bodyLeft} right={bodyRight} stroke={stroke} strokeWidth={1} />
            <polygon
              points={pts([
                [xHead - 6, yCar, 26.5],
                [xHead + 6, yCar + 2, 13.5],
                [xHead + 6, yCar + carD - 2, 13.5],
                [xHead - 6, yCar + carD, 26.5],
              ])}
              fill={bodyTop}
              stroke={stroke}
              strokeWidth={0.95}
              strokeLinejoin="round"
            />
            <polygon
              points={pts([
                [xHead - 6, yCar + carD, 26.5],
                [xHead + 6, yCar + carD - 2, 13.5],
                [xHead + 6, yCar + carD - 2, 7.5],
                [xHead - 6, yCar + carD, 7.5],
              ])}
              fill={bodyLeft}
              stroke={stroke}
              strokeWidth={0.95}
              strokeLinejoin="round"
            />
            <polygon
              points={pts([
                [xHead - 4, yCar + 3, 24],
                [xHead + 1.5, yCar + 3.5, 17.5],
                [xHead + 1.5, yCar + carD - 3.5, 17.5],
                [xHead - 4, yCar + carD - 3, 24],
              ])}
              fill={isOps ? "#0B2E3B" : "#102F46"}
            />
            <polygon
              points={pts([
                [lx, yCar + carD + 0.15, 11.5],
                [xHead - 6, yCar + carD + 0.15, 11.5],
                [xHead - 6, yCar + carD + 0.15, 13.8],
                [lx, yCar + carD + 0.15, 13.8],
              ])}
              fill={accent}
            />
            <g stroke={isOps ? "#98BFC6" : "#0B3547"} strokeWidth="1.1" fill="none">
              <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} />
              <line x1={p1[0]} y1={p1[1]} x2={p3[0]} y2={p3[1]} />
              <line x1={p2[0]} y1={p2[1]} x2={p4[0]} y2={p4[1]} />
              <line x1={p3[0]} y1={p3[1]} x2={p4[0]} y2={p4[1]} />
            </g>
          </g>
        );
      })()}

      {/* Leader line + floating pill badge */}
      <line x1={anchorX} y1={anchorY} x2={lblX} y2={lblY + 9} stroke={accent} strokeWidth="1" strokeDasharray="2 2" opacity={0.75} />
      <g transform={`translate(${lblX}, ${lblY})`}>
        <rect x={-36} y={-10} width={72} height={19} rx={9.5} fill={isOps ? "#092B39" : "#FFFFFF"} stroke={accent} strokeWidth="1.2" />
        <text x={0} y={3} textAnchor="middle" fill={isOps ? "#F0F8F8" : "#0B3547"} fontSize="9.2" fontWeight="700" style={{ fontFamily: "var(--kr-font-mono)" }}>
          {label}
        </text>
      </g>
    </g>
  );
}

type StoryStep = 0 | 1 | 2 | 3 | 4;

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
  fallbackTrainNo = null,
  transferType = "same-station",
  fromStationCode = null,
  toStationCode = null,
  transferDistanceKm = null,
  className,
}: IsometricSwitchStripProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [step, setStep] = useState<StoryStep>(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay || reduceMotion) return;
    const timer = window.setInterval(() => {
      setStep((prev) => ((prev + 1) % 5) as StoryStep);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [autoPlay, reduceMotion]);

  const aspect = ASPECT_META[status];
  const accent = isOps ? "#7DDDD6" : "#00658C";
  const signal = isOps ? "#22d3ee" : "#14B8C4";
  const railColor = isOps ? "#5EA5B8" : "#4E6B7A";
  const ballastTop = isOps ? "#0D2B36" : "#CBDDE3";
  const ballastSide = isOps ? "#081C24" : "#AEC7D0";
  const sleeperColor = isOps ? "#1D4452" : "#8FA9B5";

  const shift = (dx: number, dy = 0): [number, number] => {
    const [x1, y1] = iso(dx, dy, 0);
    const [x0, y0] = iso(0, 0, 0);
    return [x1 - x0, y1 - y0];
  };

  // Story animation offsets for T1, T2, and Yellow Fallback Train
  const t1Offset = step === 0 ? shift(-115) : shift(0);
  const t2Offset = step >= 2 ? shift(115) : shift(0);
  const fbOffset = step === 4 ? shift(125) : shift(0);

  const transferBadge =
    transferType === "cross-terminal" && fromStationCode && toStationCode
      ? `${fromStationCode} → ${toStationCode} (~${(transferDistanceKm ?? 0).toFixed(1)} km)`
      : typeof transferMinutes === "number" && Number.isFinite(transferMinutes)
        ? `${station} (${Math.round(transferMinutes)}m walk)`
        : station;

  const stepsMeta: Array<{ id: StoryStep; label: string; narration: string }> = [
    {
      id: 0,
      label: "1. T1 Arrives",
      narration: `Train ${train1} rolls into ${station} along the inbound lane while Train ${train2} waits on the onward platform.`,
    },
    {
      id: 1,
      label: "2. Deboard & Walk",
      narration: `Passengers step off Train ${train1} and walk across the ${station} island platform toward Train ${train2}.`,
    },
    {
      id: 2,
      label: "3. T2 Departs",
      narration: `Passengers board Train ${train2}; the signal clears and Train ${train2} accelerates out of ${station}.`,
    },
    {
      id: 3,
      label: "4. Missed T2?",
      narration: `If fog delay causes a missed connection at ${station}, passengers are guided to the yellow fallback lane.`,
    },
    {
      id: 4,
      label: "5. Fallback Go",
      narration: `Passengers board ${fallbackTrainNo ? `Fallback Train ${fallbackTrainNo}` : "the standby fallback train"} on the yellow lane and continue their journey safely.`,
    },
  ];

  const currentStory = stepsMeta[step];
  const [mx1, my1] = iso(-75, -18, 0);
  const [mx2, my2] = iso(-75, -18, 44);
  const activeLampY =
    status === "CRITICAL" ? my2 - 9 : status === "AT_RISK" ? my2 - 3 : my2 + 3;

  // Passenger walk coordinates across island platform
  const [pT1x, pT1y] = iso(10, -40, 12);
  const [pT2x, pT2y] = iso(18, 12, 12);
  const [pFBx, pFBy] = iso(18, 86, 12);

  return (
    <div
      className={cn(
        "overflow-hidden rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4",
        className,
      )}
    >
      {/* Top concise status bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: aspect.color }}
            aria-hidden="true"
          />
          <span className="font-semibold text-[var(--text)]">{aspect.label}</span>
          <span className="rounded-full bg-[var(--surface-mist)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--action)]">
            {transferBadge}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {typeof fogVelocityKmh === "number" && Number.isFinite(fogVelocityKmh) ? (
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
              {Math.round(fogVelocityKmh)} km/h
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            aria-pressed={autoPlay}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--action)] transition-colors hover:border-[var(--accent)]"
          >
            {autoPlay ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{autoPlay ? "Pause Story" : "Play Story"}</span>
          </button>
        </div>
      </div>

      {/* Unified 3-Lane Isometric Junction Story Plinth */}
      <svg
        viewBox="0 0 840 365"
        className="mx-auto block h-auto w-full"
        role="img"
        aria-label={`Interactive 3-lane junction transfer story at ${station}`}
      >
        <defs>
          <filter id="storyGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Floating Beveled Plinth Slab */}
        <IsoBox
          x={-235}
          y={-88}
          z={-16}
          w={470}
          d={220}
          h={16}
          top={isOps ? "#0B2934" : "#F4FAFC"}
          left={isOps ? "#071C24" : "#D4E5EC"}
          right={isOps ? "#05141A" : "#C1D7E0"}
          stroke={isOps ? "#1D4E5E" : "#B2CCD6"}
          strokeWidth={1.1}
        />

        {/* Lane 1: Inbound Track (T1) */}
        {[
          { yc: -52, isYellow: false, label: "LANE 1 · INBOUND" },
          { yc: 20, isYellow: false, label: "LANE 2 · ONWARD" },
          { yc: 92, isYellow: true, label: "LANE 3 · FALLBACK" },
        ].map(({ yc, isYellow }) => (
          <g key={yc}>
            <IsoBox
              x={-220}
              y={yc - 14}
              z={0}
              w={440}
              d={28}
              h={3}
              top={isYellow ? (isOps ? "#3A2F12" : "#FEF3C7") : ballastTop}
              left={isYellow ? (isOps ? "#29210C" : "#FDE68A") : ballastSide}
              right={isYellow ? (isOps ? "#1F1809" : "#F5C451") : ballastSide}
              stroke={isYellow ? "#f59e0b" : isOps ? "#163F4D" : "#B4CCD4"}
              strokeWidth={isYellow ? 0.9 : 0.6}
            />
            {Array.from({ length: 22 }, (_, i) => -206 + i * 19).map((sx) => (
              <polygon
                key={sx}
                points={pts([
                  [sx, yc - 11, 3.3],
                  [sx + 4, yc - 11, 3.3],
                  [sx + 4, yc + 11, 3.3],
                  [sx, yc + 11, 3.3],
                ])}
                fill={isYellow ? "#d97706" : sleeperColor}
                fillOpacity={isYellow ? 0.65 : 1}
              />
            ))}
            {[-6.5, 6.5].map((off) => {
              const [x1, y1] = iso(-220, yc + off, 4.4);
              const [x2, y2] = iso(220, yc + off, 4.4);
              return (
                <line
                  key={off}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isYellow ? "#f59e0b" : railColor}
                  strokeWidth={isYellow ? 2.2 : 1.7}
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        ))}

        {/* Island Platform between Lane 1 & Lane 2 */}
        <IsoBox
          x={-48}
          y={-32}
          z={0}
          w={128}
          d={34}
          h={9}
          top={isOps ? "#133E4E" : "#E3EFF4"}
          left={isOps ? "#0C2A35" : "#C6DCE5"}
          right={isOps ? "#082029" : "#B2CCD7"}
          stroke={isOps ? "#245869" : "#9BB7C4"}
          strokeWidth={1}
        />
        {/* Canopy Pillars & Roof */}
        {[-32, 16, 64].map((px) => (
          <IsoBox key={px} x={px} y={-16} z={9} w={3} d={3} h={24} top="#648594" left="#4E6D7C" right="#3E5866" stroke="none" />
        ))}
        <IsoBox
          x={-42}
          y={-28}
          z={33}
          w={116}
          d={26}
          h={4}
          top={isOps ? "#1B5668" : "#DDF3F8"}
          left={isOps ? "#13404E" : "#B6DCE5"}
          right={isOps ? "#0E313C" : "#9DCAD6"}
          stroke={accent}
          strokeWidth={1}
        />
        {/* Station Signboard */}
        {(() => {
          const [sx, sy] = iso(16, -15, 42);
          return (
            <g transform={`translate(${sx}, ${sy})`}>
              <rect x={-26} y={-10} width={52} height={17} rx={5} fill={isOps ? "#092B39" : "#00658C"} stroke={accent} strokeWidth="1" />
              <text x={0} y={2} textAnchor="middle" fill="#FFFFFF" fontSize="9.2" fontWeight="700" style={{ fontFamily: "var(--kr-font-mono)" }}>
                {station}
              </text>
            </g>
          );
        })()}

        {/* Crosswalk connector to Yellow Fallback Lane */}
        <line
          x1={iso(16, 20, 4.6)[0]}
          y1={iso(16, 20, 4.6)[1]}
          x2={iso(16, 92, 4.6)[0]}
          y2={iso(16, 92, 4.6)[1]}
          stroke="#f59e0b"
          strokeWidth="2.5"
          strokeDasharray="4 4"
        />

        {/* Animated Passenger Dots telling the story */}
        {!reduceMotion && step === 1 ? (
          <>
            {[0, 0.5, 1.0].map((delay) => (
              <motion.circle
                key={delay}
                r={3.8}
                fill={signal}
                filter="url(#storyGlow)"
                animate={{ cx: [pT1x, pT2x], cy: [pT1y, pT2y], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.0, delay, repeat: Infinity, ease: "easeInOut" }}
              />
            ))}
          </>
        ) : null}
        {!reduceMotion && step === 3 ? (
          <>
            {[0, 0.5, 1.0].map((delay) => (
              <motion.circle
                key={delay}
                r={4}
                fill="#f59e0b"
                filter="url(#storyGlow)"
                animate={{ cx: [pT2x, pFBx], cy: [pT2y, pFBy], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.1, delay, repeat: Infinity, ease: "easeInOut" }}
              />
            ))}
          </>
        ) : null}

        {/* 3-Aspect Signal Mast */}
        <g>
          <line x1={mx1} y1={my1} x2={mx2} y2={my2} stroke={isOps ? "#6B9FA1" : "#334155"} strokeWidth="2.6" />
          <rect x={mx2 - 5} y={my2 - 14} width={10} height={22} rx={4} fill={isOps ? "#061820" : "#1E293B"} />
          <circle cx={mx2} cy={my2 - 9} r={2.3} fill={status === "CRITICAL" ? "#ef4444" : "#334155"} />
          <circle cx={mx2} cy={my2 - 3} r={2.3} fill={status === "AT_RISK" ? "#f59e0b" : "#334155"} />
          <circle cx={mx2} cy={my2 + 3} r={2.3} fill={status === "SAFE" ? "#10b981" : "#334155"} />
          {!reduceMotion ? (
            <motion.circle
              cx={mx2}
              cy={activeLampY}
              r={4}
              fill="none"
              stroke={aspect.color}
              strokeWidth="1.5"
              animate={{ r: [3, 12], opacity: [0.9, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
            />
          ) : null}
        </g>

        {/* Train 1 (Inbound Lane 1) */}
        <motion.g
          initial={false}
          animate={{ x: t1Offset[0], y: t1Offset[1] }}
          transition={reduceMotion ? { duration: 0 } : { duration: 1.4, ease: "easeOut" }}
        >
          <IsoTrain
            xHead={42}
            yCenter={-52}
            isOps={isOps}
            bodyTop={isOps ? "#1D5E70" : "#FFFFFF"}
            bodyLeft={isOps ? "#124250" : "#DDF3F8"}
            bodyRight={isOps ? "#0B2C36" : "#BEDEE6"}
            accent={signal}
            label={`T1 · ${train1}`}
            coaches={1}
            showHeadlight
            reduceMotion={reduceMotion}
          />
        </motion.g>

        {/* Train 2 (Onward Lane 2) */}
        <motion.g
          initial={false}
          animate={{ x: t2Offset[0], y: t2Offset[1] }}
          transition={reduceMotion ? { duration: 0 } : { duration: 1.5, ease: "easeInOut" }}
        >
          <IsoTrain
            xHead={42}
            yCenter={20}
            isOps={isOps}
            bodyTop={isOps ? "#1A4D5E" : "#F0F9FB"}
            bodyLeft={isOps ? "#103744" : "#CFE8EE"}
            bodyRight={isOps ? "#09242E" : "#B4D6DF"}
            accent={accent}
            label={`T2 · ${train2}`}
            coaches={1}
            showHeadlight={step >= 2}
            reduceMotion={reduceMotion}
          />
        </motion.g>

        {/* Fallback Recovery Train (Yellow Lane 3) */}
        <motion.g
          initial={false}
          animate={{ x: fbOffset[0], y: fbOffset[1] }}
          transition={reduceMotion ? { duration: 0 } : { duration: 1.5, ease: "easeInOut" }}
        >
          <IsoTrain
            xHead={42}
            yCenter={92}
            isOps={isOps}
            bodyTop={isOps ? "#4A3A12" : "#FEF9E7"}
            bodyLeft={isOps ? "#33280C" : "#FDE68A"}
            bodyRight={isOps ? "#241C08" : "#F5C451"}
            accent="#f59e0b"
            label={fallbackTrainNo ? `FB · ${fallbackTrainNo}` : "FB · STBY"}
            coaches={1}
            labelLift={16}
            showHeadlight={step === 4}
            opacity={step >= 3 ? 1 : 0.72}
            reduceMotion={reduceMotion}
          />
        </motion.g>
      </svg>

      {/* Story Narration Caption */}
      <div className="mt-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text)]">
        <span className="mr-2 font-mono font-bold text-[var(--action)]">{currentStory.label}:</span>
        <span>{currentStory.narration}</span>
      </div>

      {/* Interactive 5-Step Story Buttons */}
      <div
        className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5"
        role="group"
        aria-label="Junction transfer story steps"
      >
        {stepsMeta.map((item) => {
          const isSelected = item.id === step;
          const isFallbackStep = item.id >= 3;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                setAutoPlay(false);
                setStep(item.id);
              }}
              className={cn(
                "cursor-pointer rounded-full border px-2 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                isSelected
                  ? isFallbackStep
                    ? "border-[#f59e0b] bg-[#FEF3C7] text-[#92400E]"
                    : "border-[var(--accent)] bg-[var(--surface-mist)] text-[var(--action)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
