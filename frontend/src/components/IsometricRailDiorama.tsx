import { motion, useReducedMotion } from "motion/react";
import { Play } from "lucide-react";
import { useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export type DioramaStage = "track" | "transfer" | "fallback";

export interface IsometricRailDioramaProps {
  train1No?: string;
  train2No?: string;
  interchangeCode?: string;
  transferType?: "same-station" | "cross-terminal";
  fromStationCode?: string | null;
  toStationCode?: string | null;
  transferDistanceKm?: number | null;
  walkMins?: number | null;
  bufferMins?: number | null;
  visibilityMeters?: number | null;
  riskStatus?: RiskStatus;
  mobility?: string | null;
  fallbackTrainNo?: string | null;
  onPulseClick?: () => void;
  className?: string;
}

const OX = 420;
const OY = 165;
const COS30 = 0.866;
const SIN30 = 0.5;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS30) * 10) / 10,
    Math.round((OY + (x + y) * SIN30 - z) * 10) / 10,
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
  opacity = 1,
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
  opacity?: number;
}) {
  return (
    <g opacity={opacity}>
      {/* Left face (y + d) */}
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
      {/* Right face (x + w) */}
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
      {/* Top face (z + h) */}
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

function IsoRailTrack({
  yCenter,
  xStart,
  xEnd,
  isOps,
  highlightColor,
  active = false,
}: {
  yCenter: number;
  xStart: number;
  xEnd: number;
  isOps: boolean;
  highlightColor: string;
  active?: boolean;
}) {
  const ballastTop = isOps ? "#0D2B36" : "#CBDDE3";
  const ballastSide = isOps ? "#081C24" : "#AEC7D0";
  const railColor = active ? highlightColor : isOps ? "#5EA5B8" : "#4E6B7A";
  const sleeperColor = isOps ? "#1D4452" : "#8FA9B5";
  const sleepers: number[] = [];
  for (let x = xStart + 8; x <= xEnd - 8; x += 18) sleepers.push(x);

  return (
    <g>
      {/* Ballast bed */}
      <IsoBox
        x={xStart}
        y={yCenter - 15}
        z={0}
        w={xEnd - xStart}
        d={30}
        h={3}
        top={ballastTop}
        left={ballastSide}
        right={ballastSide}
        stroke={isOps ? "#163F4D" : "#B4CCD4"}
        strokeWidth={0.6}
      />
      {/* Concrete/wood sleepers */}
      {sleepers.map((sx) => (
        <polygon
          key={sx}
          points={pts([
            [sx, yCenter - 12, 3.3],
            [sx + 4, yCenter - 12, 3.3],
            [sx + 4, yCenter + 12, 3.3],
            [sx, yCenter + 12, 3.3],
          ])}
          fill={sleeperColor}
        />
      ))}
      {/* Twin parallel metallic rails */}
      {[-7, 7].map((offset) => {
        const [x1, y1] = iso(xStart, yCenter + offset, 4.4);
        const [x2, y2] = iso(xEnd, yCenter + offset, 4.4);
        return (
          <line
            key={offset}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={railColor}
            strokeWidth={active ? 2.4 : 1.7}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

function IsoTrainConsist({
  xHead,
  yCenter,
  isOps,
  bodyTop,
  bodyLeft,
  bodyRight,
  accent,
  label,
  coaches = 2,
  showHeadlight = false,
  fogOpacity = 0,
  onClick,
  ariaLabel,
  dimmed = false,
  labelLift = 0,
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
  fogOpacity?: number;
  onClick?: () => void;
  ariaLabel?: string;
  dimmed?: boolean;
  labelLift?: number;
}) {
  const stroke = isOps ? "#1E5163" : "#0B3547";
  const windowFill = isOps ? "#7DDDD6" : "#14B8C4";
  const bogieColor = isOps ? "#051318" : "#1E3A47";
  const carW = 46;
  const carD = 19;
  const carH = 19;
  const gap = 5;
  const yCar = yCenter - carD / 2;

  const [anchorX, anchorY] = iso(xHead - carW / 2, yCenter, carH + 10);
  const [lblX, lblY] = iso(xHead - carW / 2, yCenter, carH + 28 + labelLift);
  const [hlX1, hlY1] = iso(xHead, yCenter - 5, 11);
  const [hlX2, hlY2] = iso(xHead + (fogOpacity > 0 ? 84 : 68), yCenter - (fogOpacity > 0 ? 28 : 22), 4);
  const [hlX3, hlY3] = iso(xHead + (fogOpacity > 0 ? 84 : 68), yCenter + (fogOpacity > 0 ? 28 : 22), 4);

  return (
    <g
      opacity={dimmed ? 0.42 : 1}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={onClick ? "cursor-pointer outline-none transition-opacity" : undefined}
    >
      {/* Headlight cone (gentle breathing animation) */}
      {showHeadlight ? (
        <motion.polygon
          points={`${hlX1},${hlY1} ${hlX2},${hlY2} ${hlX3},${hlY3}`}
          fill={isOps ? "#7DDDD6" : "#FDE68A"}
          animate={{ opacity: [0.22, Math.min(0.46, 0.36 + fogOpacity * 0.25), 0.22] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        />
      ) : null}

      {/* Trailing passenger coaches (back to front) */}
      {Array.from({ length: coaches }, (_, idx) => {
        const cx = xHead - (coaches - idx) * (carW + gap) - carW;
        return (
          <g key={idx}>
            {/* Contact shadow */}
            <polygon
              points={pts([
                [cx + 2, yCar + 2, 4],
                [cx + carW + 2, yCar + 2, 4],
                [cx + carW + 2, yCar + carD + 2, 4],
                [cx + 2, yCar + carD + 2, 4],
              ])}
              fill={isOps ? "rgba(0,0,0,0.42)" : "rgba(11,53,71,0.14)"}
            />
            {/* Bogies / Wheels */}
            <IsoBox x={cx + 6} y={yCar + 2} z={4} w={10} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={cx + carW - 16} y={yCar + 2} z={4} w={10} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            {/* Coach body */}
            <IsoBox
              x={cx}
              y={yCar}
              z={7.5}
              w={carW}
              d={carD}
              h={carH}
              top={bodyTop}
              left={bodyLeft}
              right={bodyRight}
              stroke={stroke}
              strokeWidth={0.9}
            />
            {/* Window strip on front-facing side (y + carD) */}
            {[6, 16, 26, 36].map((wx) => (
              <polygon
                key={wx}
                points={pts([
                  [cx + wx, yCar + carD + 0.1, 16.5],
                  [cx + wx + 6.5, yCar + carD + 0.1, 16.5],
                  [cx + wx + 6.5, yCar + carD + 0.1, 21.5],
                  [cx + wx, yCar + carD + 0.1, 21.5],
                ])}
                fill={windowFill}
                fillOpacity={isOps ? 0.85 : 0.6}
              />
            ))}
            {/* Accent livery stripe */}
            <polygon
              points={pts([
                [cx, yCar + carD + 0.1, 11.5],
                [cx + carW, yCar + carD + 0.1, 11.5],
                [cx + carW, yCar + carD + 0.1, 13.5],
                [cx, yCar + carD + 0.1, 13.5],
              ])}
              fill={accent}
            />
            {/* Gangway connector */}
            <IsoBox
              x={cx + carW}
              y={yCar + 5}
              z={9}
              w={gap}
              d={9}
              h={14}
              top={bogieColor}
              left={bogieColor}
              right={bogieColor}
              stroke="none"
            />
          </g>
        );
      })}

      {/* Lead Locomotive */}
      {(() => {
        const lx = xHead - carW;
        return (
          <g>
            {/* Contact shadow */}
            <polygon
              points={pts([
                [lx + 2, yCar + 2, 4],
                [xHead + 4, yCar + 2, 4],
                [xHead + 4, yCar + carD + 2, 4],
                [lx + 2, yCar + carD + 2, 4],
              ])}
              fill={isOps ? "rgba(0,0,0,0.46)" : "rgba(11,53,71,0.16)"}
            />
            <IsoBox x={lx + 6} y={yCar + 2} z={4} w={11} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={lx + carW - 16} y={yCar + 2} z={4} w={11} d={15} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            {/* Main loco body */}
            <IsoBox
              x={lx}
              y={yCar}
              z={7.5}
              w={carW - 6}
              d={carD}
              h={carH}
              top={bodyTop}
              left={bodyLeft}
              right={bodyRight}
              stroke={stroke}
              strokeWidth={1}
            />
            {/* Sloped aerodynamic nose */}
            <polygon
              points={pts([
                [xHead - 6, yCar, 26.5],
                [xHead + 6, yCar + 2, 13.5],
                [xHead + 6, yCar + carD - 2, 13.5],
                [xHead - 6, yCar + carD, 26.5],
              ])}
              fill={bodyTop}
              stroke={stroke}
              strokeWidth={0.9}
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
              strokeWidth={0.9}
            />
            {/* Angled Windshield */}
            <polygon
              points={pts([
                [xHead - 4, yCar + 3, 24],
                [xHead + 1.5, yCar + 3.5, 17.5],
                [xHead + 1.5, yCar + carD - 3.5, 17.5],
                [xHead - 4, yCar + carD - 3, 24],
              ])}
              fill={isOps ? "#0B2E3B" : "#102F46"}
            />
            {/* Accent livery band */}
            <polygon
              points={pts([
                [lx, yCar + carD + 0.1, 11.5],
                [xHead - 6, yCar + carD + 0.1, 11.5],
                [xHead - 6, yCar + carD + 0.1, 14],
                [lx, yCar + carD + 0.1, 14],
              ])}
              fill={accent}
            />
            {/* Diamond roof pantograph */}
            {(() => {
              const p1 = iso(lx + 18, yCenter, 26.5);
              const p2 = iso(lx + 26, yCenter, 34);
              const p3 = iso(lx + 10, yCenter, 34);
              const p4 = iso(lx + 18, yCenter, 39);
              return (
                <g stroke={isOps ? "#98BFC6" : "#0B3547"} strokeWidth="1.2" fill="none">
                  <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} />
                  <line x1={p1[0]} y1={p1[1]} x2={p3[0]} y2={p3[1]} />
                  <line x1={p2[0]} y1={p2[1]} x2={p4[0]} y2={p4[1]} />
                  <line x1={p3[0]} y1={p3[1]} x2={p4[0]} y2={p4[1]} />
                </g>
              );
            })()}
          </g>
        );
      })()}

      {/* Optional thin leader line when label is lifted */}
      {labelLift > 0 ? (
        <line
          x1={anchorX}
          y1={anchorY}
          x2={lblX}
          y2={lblY + 9}
          stroke={accent}
          strokeWidth="1"
          strokeDasharray="2 2"
          opacity={0.75}
        />
      ) : null}
      {/* Floating pill badge above consist */}
      <g transform={`translate(${lblX}, ${lblY})`}>
        <rect
          x={-36}
          y={-11}
          width={72}
          height={20}
          rx={10}
          fill={isOps ? "#092B39" : "#FFFFFF"}
          stroke={accent}
          strokeWidth="1.3"
        />
        <text
          x={0}
          y={2.5}
          textAnchor="middle"
          fill={isOps ? "#F0F8F8" : "#0B3547"}
          fontSize="9.5"
          fontWeight="700"
          style={{ fontFamily: "var(--kr-font-mono)" }}
        >
          {label}
        </text>
      </g>
    </g>
  );
}

export function IsometricRailDiorama({
  train1No = "—",
  train2No = "—",
  interchangeCode = "—",
  transferType = "same-station",
  fromStationCode = null,
  toStationCode = null,
  transferDistanceKm = null,
  walkMins = null,
  bufferMins = null,
  visibilityMeters = null,
  riskStatus = "SAFE",
  mobility = "standard",
  fallbackTrainNo = null,
  onPulseClick,
  className,
}: IsometricRailDioramaProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [stage, setStage] = useState<DioramaStage>("transfer");
  const [pulseKey, setPulseKey] = useState(0);

  const fireStage = (next: DioramaStage) => {
    setStage(next);
    setPulseKey((k) => k + 1);
    onPulseClick?.();
  };

  const aspectColor =
    riskStatus === "CRITICAL"
      ? "#ef4444"
      : riskStatus === "AT_RISK"
        ? "#f59e0b"
        : "#10b981";

  const accentHex = isOps ? "#7DDDD6" : "#00658C";
  const signalHex = isOps ? "#22d3ee" : "#14B8C4";
  const cardBg = isOps ? "#08202A" : "#FFFFFF";
  const canvasBg = isOps ? "#061820" : "#EEF6F9";

  // Fog opacity driven by real Open-Meteo visibilityMeters
  const fogOpacity =
    typeof visibilityMeters === "number" && Number.isFinite(visibilityMeters)
      ? visibilityMeters >= 4000
        ? 0
        : visibilityMeters >= 1500
          ? 0.16
          : 0.36
      : 0;

  const walkDur =
    mobility?.toLowerCase().includes("wheel")
      ? 5.0
      : mobility?.toLowerCase().includes("luggage")
        ? 3.6
        : 2.6;

  const bufText =
    typeof bufferMins === "number" && Number.isFinite(bufferMins)
      ? `${bufferMins > 0 ? "+" : ""}${Math.round(bufferMins)}m buffer`
      : "buffer --";
  const walkText =
    typeof walkMins === "number" && Number.isFinite(walkMins)
      ? `${Math.round(walkMins)}m walk`
      : "walk --";
  const visText =
    typeof visibilityMeters === "number" && Number.isFinite(visibilityMeters)
      ? `${Math.round(visibilityMeters)}m vis`
      : "vis --";

  const stageReadout =
    stage === "track"
      ? `T1 · ${train1No} inbound · ${visText}`
      : stage === "transfer"
        ? transferType === "cross-terminal" && fromStationCode && toStationCode
          ? `${fromStationCode} → ${toStationCode} (~${(transferDistanceKm ?? 0).toFixed(1)} km) · ${bufText}`
          : `${interchangeCode} · ${bufText} · ${walkText}`
        : fallbackTrainNo
          ? `Fallback ${fallbackTrainNo} ready on siding`
          : "Standby recovery siding ready";

  // Turnout crossover path (Track 1 -> Track 2)
  const [sw1x, sw1y] = iso(-18, -32, 4.6);
  const [sw2x, sw2y] = iso(58, 52, 4.6);
  const turnoutPath = `M ${sw1x} ${sw1y} C ${(sw1x + sw2x) / 2} ${sw1y}, ${(sw1x + sw2x) / 2} ${sw2y}, ${sw2x} ${sw2y}`;

  // Platform passenger transfer dots path
  const [pf1x, pf1y] = iso(-5, -8, 12);
  const [pf2x, pf2y] = iso(40, 28, 12);

  return (
    <section
      aria-label="Live Corridor Telemetry"
      className={cn(
        "overflow-hidden rounded-[16px] border border-[var(--border)] shadow-[var(--kr-shadow-card)]",
        className,
      )}
      style={{ backgroundColor: cardBg }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <h3 className="font-[family-name:var(--kr-font-display)] text-sm font-bold tracking-tight text-[var(--text)] sm:text-[15px]">
            Live Corridor Telemetry
          </h3>
          <span className="hidden rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)] sm:inline-block">
            {isOps ? "ISOMETRIC RELAY" : "LIVE DIORAMA"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fireStage(stage)}
            aria-label={isOps ? "Dispatch telemetry pulse" : "Replay live pulse"}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-1 text-[11px] font-semibold text-[var(--action)] transition-colors hover:border-[var(--accent)]"
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            <span>{isOps ? "Dispatch" : "Check"}</span>
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-mist)] px-2.5 py-1 text-[11px] font-semibold text-[var(--action)]">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span
                className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                style={{ backgroundColor: aspectColor }}
              />
              <span
                className="relative inline-flex h-2 w-2 rounded-full"
                style={{ backgroundColor: aspectColor }}
              />
            </span>
            {riskStatus.replace("_", " ")}
          </span>
        </div>
      </div>

      {/* Isometric Architectural Diorama Canvas */}
      <div className="relative px-3 pt-3 sm:px-5" style={{ backgroundColor: canvasBg }}>
        <svg
          viewBox="0 0 840 430"
          className="mx-auto block h-auto w-full max-w-[920px]"
          role="img"
          aria-label="Interactive isometric railway diorama"
        >
          <defs>
            <linearGradient id="fogBand" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isOps ? "#7DDDD6" : "#FFFFFF"} stopOpacity="0" />
              <stop offset="50%" stopColor={isOps ? "#98BFC6" : "#FFFFFF"} stopOpacity="1" />
              <stop offset="100%" stopColor={isOps ? "#7DDDD6" : "#FFFFFF"} stopOpacity="0" />
            </linearGradient>
            <filter id="dioramaGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 1. Floating Isometric Plinth Slab */}
          <IsoBox
            x={-210}
            y={-110}
            z={-16}
            w={440}
            d={265}
            h={16}
            top={isOps ? "#0B2934" : "#F5FAFC"}
            left={isOps ? "#071C24" : "#D4E5EC"}
            right={isOps ? "#05141A" : "#C1D7E0"}
            stroke={isOps ? "#1D4E5E" : "#B2CCD6"}
            strokeWidth={1.1}
          />
          {/* Subtle terrain grid lines */}
          {[-150, -90, -30, 30, 90, 150, 210].map((gx) => {
            const [x1, y1] = iso(gx, -108, 0.2);
            const [x2, y2] = iso(gx, 153, 0.2);
            return (
              <line
                key={`gx-${gx}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isOps ? "#123C4B" : "#DFEEF3"}
                strokeWidth="0.6"
              />
            );
          })}

          {/* 2. Three Parallel Broad-Gauge Tracks (Inbound, Onward, Fallback Siding) */}
          <IsoRailTrack
            yCenter={-32}
            xStart={-205}
            xEnd={225}
            isOps={isOps}
            highlightColor={signalHex}
            active={stage === "track"}
          />
          <IsoRailTrack
            yCenter={52}
            xStart={-205}
            xEnd={225}
            isOps={isOps}
            highlightColor={signalHex}
            active={stage === "transfer"}
          />
          <IsoRailTrack
            yCenter={118}
            xStart={-140}
            xEnd={195}
            isOps={isOps}
            highlightColor="#f59e0b"
            active={stage === "fallback"}
          />

          {/* Curved Isometric Turnout / Crossover (Track 1 -> Track 2) */}
          <path
            d={turnoutPath}
            fill="none"
            stroke={stage === "transfer" ? signalHex : isOps ? "#296070" : "#7A9AA8"}
            strokeWidth={stage === "transfer" ? 3 : 2}
            strokeDasharray="6 5"
          />
          {stage === "transfer" ? (
            <motion.path
              key={`turnout-pulse-${pulseKey}`}
              d={turnoutPath}
              fill="none"
              stroke={signalHex}
              strokeWidth="4"
              strokeLinecap="round"
              filter="url(#dioramaGlow)"
              initial={{ pathLength: 0, opacity: 1 }}
              animate={{ pathLength: 1, opacity: [1, 0.9, 0.2] }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
          ) : null}

          {/* 3. Station Island Platform Deck & Canopy Roof */}
          <g
            onClick={() => fireStage("transfer")}
            role="button"
            tabIndex={0}
            aria-label={`Select ${interchangeCode} station platform`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fireStage("transfer");
              }
            }}
            className="cursor-pointer outline-none"
          >
            {/* Platform slab */}
            <IsoBox
              x={-55}
              y={-12}
              z={0}
              w={140}
              d={44}
              h={10}
              top={isOps ? "#133E4E" : "#E3EFF4"}
              left={isOps ? "#0C2A35" : "#C6DCE5"}
              right={isOps ? "#082029" : "#B2CCD7"}
              stroke={stage === "transfer" ? accentHex : isOps ? "#245869" : "#9BB7C4"}
              strokeWidth={stage === "transfer" ? 1.5 : 0.9}
            />
            {/* Safety edge stripe */}
            {[-9.5, 29].map((sy) => (
              <polygon
                key={sy}
                points={pts([
                  [-52, sy, 10.3],
                  [82, sy, 10.3],
                  [82, sy + 2.5, 10.3],
                  [-52, sy + 2.5, 10.3],
                ])}
                fill={riskStatus === "CRITICAL" ? "#ef4444" : "#f59e0b"}
                fillOpacity={0.85}
              />
            ))}
            {/* Canopy Pillars */}
            {[
              [-35, 10],
              [15, 10],
              [65, 10],
            ].map(([px, py]) => (
              <IsoBox
                key={px}
                x={px}
                y={py}
                z={10}
                w={3}
                d={3}
                h={26}
                top={isOps ? "#2B6678" : "#648594"}
                left={isOps ? "#1C4857" : "#4E6D7C"}
                right={isOps ? "#123440" : "#3E5866"}
                stroke="none"
              />
            ))}
            {/* Canopy Roof */}
            <IsoBox
              x={-48}
              y={-6}
              z={36}
              w={126}
              d={32}
              h={4.5}
              top={isOps ? "#1B5668" : "#DDF3F8"}
              left={isOps ? "#13404E" : "#B6DCE5"}
              right={isOps ? "#0E313C" : "#9DCAD6"}
              stroke={accentHex}
              strokeWidth={1.1}
            />
            {/* Station Signboard */}
            {(() => {
              const [sx, sy] = iso(15, 10, 46);
              return (
                <g transform={`translate(${sx}, ${sy})`}>
                  <rect
                    x={-28}
                    y={-11}
                    width={56}
                    height={18}
                    rx={5}
                    fill={isOps ? "#092B39" : "#00658C"}
                    stroke={accentHex}
                    strokeWidth="1"
                  />
                  <text
                    x={0}
                    y={1.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="9.5"
                    fontWeight="700"
                    style={{ fontFamily: "var(--kr-font-mono)" }}
                  >
                    {interchangeCode}
                  </text>
                </g>
              );
            })()}
          </g>

          {/* Animated passenger/transfer dots along the platform (3 staggered dots) */}
          {!reduceMotion ? (
            <>
              {[0, 0.9, 1.8].map((delay) => (
                <motion.circle
                  key={delay}
                  r={stage === "transfer" ? 3.5 : 2.6}
                  fill={signalHex}
                  filter="url(#dioramaGlow)"
                  animate={{
                    cx: [pf1x, pf2x],
                    cy: [pf1y, pf2y],
                    opacity: [0, stage === "transfer" ? 1 : 0.65, stage === "transfer" ? 1 : 0.65, 0],
                  }}
                  transition={{
                    duration: walkDur,
                    delay,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              ))}
            </>
          ) : null}

          {/* Cross-Terminal City Walkway label if MS -> MAS */}
          {transferType === "cross-terminal" && fromStationCode && toStationCode ? (
            <g>
              <line
                x1={iso(-85, -32, 16)[0]}
                y1={iso(-85, -32, 16)[1]}
                x2={iso(-55, 10, 16)[0]}
                y2={iso(-55, 10, 16)[1]}
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeDasharray="4 4"
              />
              <g transform={`translate(${iso(-78, -10, 26)[0]}, ${iso(-78, -10, 26)[1]})`}>
                <rect x={-36} y={-9} width={72} height={16} rx={8} fill="#f59e0b" />
                <text
                  x={0}
                  y={2}
                  textAnchor="middle"
                  fill="#092B39"
                  fontSize="8.5"
                  fontWeight="700"
                  style={{ fontFamily: "var(--kr-font-mono)" }}
                >
                  {`~${(transferDistanceKm ?? 0).toFixed(1)} km`}
                </text>
              </g>
            </g>
          ) : null}

          {/* 3-Aspect Railway Signal Mast with live pulse halo */}
          {(() => {
            const [mx1, my1] = iso(-68, -6, 0);
            const [mx2, my2] = iso(-68, -6, 46);
            const activeLampY =
              riskStatus === "CRITICAL" ? my2 - 9 : riskStatus === "AT_RISK" ? my2 - 3 : my2 + 3;
            return (
              <g>
                <line x1={mx1} y1={my1} x2={mx2} y2={my2} stroke={isOps ? "#6B9FA1" : "#334155"} strokeWidth="2.6" />
                <rect x={mx2 - 5} y={my2 - 14} width={10} height={22} rx={4} fill={isOps ? "#061820" : "#1E293B"} />
                <circle cx={mx2} cy={my2 - 9} r={2.3} fill={riskStatus === "CRITICAL" ? "#ef4444" : "#334155"} />
                <circle cx={mx2} cy={my2 - 3} r={2.3} fill={riskStatus === "AT_RISK" ? "#f59e0b" : "#334155"} />
                <circle cx={mx2} cy={my2 + 3} r={2.3} fill={riskStatus === "SAFE" ? "#10b981" : "#334155"} />
                {!reduceMotion ? (
                  <motion.circle
                    key={`mast-halo-${pulseKey}`}
                    cx={mx2}
                    cy={activeLampY}
                    r={4}
                    fill="none"
                    stroke={aspectColor}
                    strokeWidth="1.5"
                    initial={{ r: 3, opacity: 0.95 }}
                    animate={{ r: 12, opacity: 0 }}
                    transition={{ duration: 1.0, ease: "easeOut" }}
                  />
                ) : null}
              </g>
            );
          })()}

          {/* 4. Articulated Isometric Trains */}
          {/* Train 1 (Inbound gliding down Track 1) */}
          <motion.g
            key={`t1-arrival-${pulseKey}`}
            initial={reduceMotion ? false : { x: -34, y: -19 }}
            animate={{ x: 0, y: 0 }}
            transition={{ duration: 1.35, ease: "easeOut" }}
          >
            <IsoTrainConsist
              xHead={-15}
              yCenter={-32}
              isOps={isOps}
              bodyTop={isOps ? "#1D5E70" : "#FFFFFF"}
              bodyLeft={isOps ? "#124250" : "#DDF3F8"}
              bodyRight={isOps ? "#0B2C36" : "#BEDEE6"}
              accent={signalHex}
              label={`T1 · ${train1No}`}
              coaches={2}
              showHeadlight
              fogOpacity={fogOpacity}
              dimmed={stage === "fallback"}
              onClick={() => fireStage("track")}
              ariaLabel={`Select Train 1 ${train1No}`}
            />
          </motion.g>

          {/* Train 2 (Onward on Track 2) */}
          <IsoTrainConsist
            xHead={135}
            yCenter={52}
            isOps={isOps}
            bodyTop={isOps ? "#1A4D5E" : "#F0F9FB"}
            bodyLeft={isOps ? "#103744" : "#CFE8EE"}
            bodyRight={isOps ? "#09242E" : "#B4D6DF"}
            accent={accentHex}
            label={`T2 · ${train2No}`}
            coaches={2}
            dimmed={stage === "fallback"}
            onClick={() => fireStage("transfer")}
            ariaLabel={`Select Train 2 ${train2No}`}
          />

          {/* Fallback Standby Train (on Siding Track 3, lifted label with leader line) */}
          <IsoTrainConsist
            xHead={70}
            yCenter={118}
            isOps={isOps}
            bodyTop={isOps ? "#3D3418" : "#FEF9E7"}
            bodyLeft={isOps ? "#2B2411" : "#FDE68A"}
            bodyRight={isOps ? "#1D180B" : "#F5C451"}
            accent="#f59e0b"
            label={fallbackTrainNo ? `FB · ${fallbackTrainNo}` : "FB · STBY"}
            coaches={1}
            labelLift={22}
            dimmed={stage !== "fallback"}
            onClick={() => fireStage("fallback")}
            ariaLabel="Select Fallback Recovery Siding"
          />

          {/* 5. Open-Meteo Atmospheric Fog Layer */}
          {fogOpacity > 0 ? (
            <motion.g
              opacity={fogOpacity}
              animate={reduceMotion ? undefined : { x: [-18, 18, -18] }}
              transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none"
            >
              <rect x="60" y="90" width="720" height="44" rx="22" fill="url(#fogBand)" />
              <rect x="110" y="210" width="660" height="52" rx="26" fill="url(#fogBand)" />
            </motion.g>
          ) : null}
        </svg>

        {/* Bottom 3 clean stage selector buttons */}
        <div
          className="grid grid-cols-3 gap-2 pb-4 pt-1"
          role="group"
          aria-label="Corridor telemetry stages"
        >
          {(["track", "transfer", "fallback"] as DioramaStage[]).map((stageId) => {
            const isSelected = stage === stageId;
            return (
              <button
                key={stageId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => fireStage(stageId)}
                className={cn(
                  "cursor-pointer rounded-full border py-2 text-xs font-semibold capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--action)] shadow-xs"
                    : "border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]",
                )}
              >
                {stageId}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom status readout bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-2.5 text-[11px]">
        <span className="font-mono font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          {stage} view · {visText}
        </span>
        <span className="font-mono font-semibold text-[var(--action)] tabular-telemetry">
          {stageReadout}
        </span>
      </div>
    </section>
  );
}

