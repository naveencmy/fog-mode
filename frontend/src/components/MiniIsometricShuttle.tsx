import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export type ShuttleStage = "track" | "transfer" | "fallback";

export interface MiniIsometricShuttleProps {
  trainNumber?: string;
  interchangeCode?: string;
  status?: RiskStatus;
  activeStage?: ShuttleStage;
  onStageChange?: (stage: ShuttleStage) => void;
  className?: string;
}

const COS30 = 0.866;
const SIN30 = 0.5;
const OX = 210;
const OY = 66;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS30) * 10) / 10,
    Math.round((OY + (x + y) * SIN30 - z) * 10) / 10,
  ];
}

const NODES: Array<{ id: ShuttleStage; label: string; x: number }> = [
  { id: "track", label: "Track", x: -115 },
  { id: "transfer", label: "Transfer", x: 0 },
  { id: "fallback", label: "Fallback", x: 115 },
];

export function MiniIsometricShuttle({
  trainNumber = "—",
  interchangeCode = "—",
  status = "SAFE",
  activeStage,
  onStageChange,
  className,
}: MiniIsometricShuttleProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [internal, setInternal] = useState<ShuttleStage>(activeStage ?? "track");
  const stage = activeStage ?? internal;

  const activeNode = NODES.find((n) => n.id === stage) ?? NODES[0];
  const [locoX, locoY] = iso(activeNode.x, 0, 4);

  const accent = isOps ? "#7DDDD6" : "#00658C";
  const signal = isOps ? "#22d3ee" : "#14B8C4";
  const ballastTop = isOps ? "#0D2B36" : "#CFE3EA";
  const sleeperColor = isOps ? "#1D4452" : "#95B3C0";
  const riskHex =
    status === "CRITICAL" ? "#ef4444" : status === "AT_RISK" ? "#f59e0b" : "#10b981";

  const handleSelect = (next: ShuttleStage) => {
    setInternal(next);
    onStageChange?.(next);
  };

  return (
    <section
      aria-label="Mini Isometric Shuttle Telemetry"
      className={cn(
        "rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)]",
        className,
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-[family-name:var(--kr-font-display)] text-sm font-bold text-[var(--text)]">
          Live Corridor Telemetry
        </h3>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-mist)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)]">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: riskHex }}
            aria-hidden="true"
          />
          {trainNumber} → {interchangeCode}
        </span>
      </div>

      <div className="overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)]/60 px-2 py-2">
        <svg
          viewBox="0 0 420 130"
          className="mx-auto block h-auto w-full"
          role="img"
          aria-label="Mini isometric railway shuttle track"
        >
          <defs>
            <linearGradient id="miniSunMist" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isOps ? "#0D3443" : "#E6F4FA"} />
              <stop offset="100%" stopColor={isOps ? "#092B39" : "#F4FAFC"} />
            </linearGradient>
            <linearGradient id="miniHeadlight" x1="0" y1="0.5" x2="1" y2="0">
              <stop offset="0%" stopColor={stage === "fallback" ? "#F59E0B" : "#FEF08A"} stopOpacity="0.6" />
              <stop offset="100%" stopColor={stage === "fallback" ? "#F59E0B" : "#FEF08A"} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Soft Sun-Mist Sky & Horizon Backdrop */}
          <rect x="0" y="0" width="420" height="130" rx="10" fill="url(#miniSunMist)" />

          {/* Tilted 2:1 isometric rail bed */}
          <polygon
            points={[
              iso(-155, -14, 0),
              iso(155, -14, 0),
              iso(155, 14, 0),
              iso(-155, 14, 0),
            ]
              .map((p) => p.join(","))
              .join(" ")}
            fill={ballastTop}
          />
          {Array.from({ length: 16 }, (_, i) => -140 + i * 18.5).map((sx) => (
            <polygon
              key={sx}
              points={[
                iso(sx, -10, 0.4),
                iso(sx + 4, -10, 0.4),
                iso(sx + 4, 10, 0.4),
                iso(sx, 10, 0.4),
              ]
                .map((p) => p.join(","))
                .join(" ")}
              fill={sleeperColor}
            />
          ))}
          {[-5.5, 5.5].map((off) => {
            const [x1, y1] = iso(-155, off, 1.8);
            const [x2, y2] = iso(155, off, 1.8);
            return (
              <line key={off} x1={x1} y1={y1} x2={x2} y2={y2} stroke={accent} strokeWidth="1.4" strokeOpacity="0.7" />
            );
          })}

          {/* Drifting Translucent Fog / Mist Wisps along track bed */}
          {!reduceMotion && (
            <>
              <motion.ellipse
                cx={145}
                cy={58}
                rx={38}
                ry={7}
                fill={isOps ? "#7DDDD6" : "#FFFFFF"}
                opacity={0.18}
                animate={{ cx: [135, 165, 135] }}
                transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              />
              <motion.ellipse
                cx={275}
                cy={76}
                rx={44}
                ry={8}
                fill={isOps ? "#7DDDD6" : "#FFFFFF"}
                opacity={0.16}
                animate={{ cx: [285, 255, 285] }}
                transition={{ duration: 8.5, repeat: Infinity, ease: "easeInOut" }}
              />
            </>
          )}

          {/* 3 Beacon Nodes */}
          {NODES.map((node) => {
            const [nx, ny] = iso(node.x, 0, 2);
            const isSelected = node.id === stage;
            const nodeColor =
              node.id === "fallback" ? "#F59E0B" : node.id === "transfer" ? "#0E7490" : signal;
            return (
              <g
                key={node.id}
                onClick={() => handleSelect(node.id)}
                role="button"
                tabIndex={0}
                aria-label={`Select ${node.label} stage`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelect(node.id);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                {isSelected && !reduceMotion ? (
                  <motion.circle
                    key={`${node.id}-ring`}
                    cx={nx}
                    cy={ny}
                    r={6}
                    fill="none"
                    stroke={nodeColor}
                    strokeWidth="2"
                    initial={{ r: 5, opacity: 0.9 }}
                    animate={{ r: 20, opacity: 0 }}
                    transition={{ duration: 1.0, ease: "easeOut" }}
                  />
                ) : null}
                <circle
                  cx={nx}
                  cy={ny}
                  r={isSelected ? 5.5 : 4}
                  fill={isSelected ? nodeColor : isOps ? "#092B39" : "#FFFFFF"}
                  stroke={nodeColor}
                  strokeWidth="1.6"
                />
              </g>
            );
          })}

          {/* Sliding Stylized Isometric Locomotive (No thick cartoon outlines) */}
          <motion.g
            initial={false}
            animate={{ x: locoX, y: locoY }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 240, damping: 24 }
            }
            className="pointer-events-none"
          >
            {/* Soft glowing headlight cone */}
            <polygon points="14,-5 52,-22 52,-4" fill="url(#miniHeadlight)" />
            {/* Ground shadow */}
            <polygon points="-16,6 4,-4 18,3 -2,13" fill="#0F172A" opacity="0.16" />
            {/* Roof & nose */}
            <polygon
              points="-16,-3 4,-13 18,-6 -2,4"
              fill={stage === "fallback" ? "#FEF3C7" : "#E2E8F0"}
            />
            {/* Left shaded side */}
            <polygon
              points="-16,-3 -2,4 -2,11 -16,4"
              fill={stage === "fallback" ? "#D97706" : stage === "transfer" ? "#0E7490" : "#1E3A4C"}
            />
            {/* Right front/side with aerodynamic cab accent */}
            <polygon
              points="-2,4 18,-6 18,1 -2,11"
              fill={stage === "fallback" ? "#F59E0B" : stage === "transfer" ? "#14B8C4" : "#00658C"}
            />
            {/* Recessed dark cab windshield */}
            <polygon points="6,-1 15,-5 15,-2 6,2" fill="#0F172A" opacity="0.88" />
            {/* Waist accent stripe */}
            <line x1="-15" y1="1" x2="-3" y2="7" stroke="#F8FAFC" strokeWidth="1.1" opacity="0.85" />
          </motion.g>
        </svg>
      </div>

      {/* 3 clean selector buttons */}
      <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Shuttle stage selector">
        {NODES.map((node) => {
          const isSelected = node.id === stage;
          return (
            <button
              key={node.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleSelect(node.id)}
              className={cn(
                "cursor-pointer rounded-full border py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                isSelected
                  ? "border-[var(--accent)] bg-[var(--surface-mist)] text-[var(--action)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]",
              )}
            >
              {node.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

