import { motion } from "motion/react";
import { useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export type RelayStage = "track" | "transfer" | "fallback";

export interface IsometricRailRelayProps {
  trainNo?: string;
  interchangeCode?: string;
  visibilityMeters?: number | null;
  bufferMins?: number | null;
  riskStatus?: RiskStatus;
  fallbackTrainNo?: string | null;
  onPulseClick?: () => void;
  className?: string;
}

const TRACK_PATHS: Record<RelayStage, string> = {
  track: "M 320 132 C 378 132, 392 78, 456 78",
  transfer: "M 320 148 L 456 148",
  fallback: "M 320 164 C 378 164, 392 218, 456 218",
};

export function IsometricRailRelay({
  trainNo = "13352",
  interchangeCode = "MAS",
  visibilityMeters = null,
  bufferMins = null,
  riskStatus = "SAFE",
  fallbackTrainNo = null,
  onPulseClick,
  className,
}: IsometricRailRelayProps) {
  const { isOps } = useAppMode();
  const [activeStage, setActiveStage] = useState<RelayStage>("transfer");
  const [pulseSeq, setPulseSeq] = useState(0);

  const firePulse = (stage?: RelayStage) => {
    if (stage) setActiveStage(stage);
    setPulseSeq((s) => s + 1);
    onPulseClick?.();
  };

  const statusHex =
    riskStatus === "CRITICAL"
      ? "#f87171"
      : riskStatus === "AT_RISK"
        ? "#fbbf24"
        : "#2dd4bf";

  const accentHex = isOps ? "#7DDDD6" : "#0B6E8C";
  const signalHex = isOps ? "#22d3ee" : "#14B8C4";
  const cardBg = isOps ? "#0A2530" : "#FFFFFF";
  const canvasBg = isOps ? "#071D26" : "#EEF6F9";
  const strokeMain = isOps ? "#275B6B" : "#B8D3DC";
  const blockTop = isOps ? "#133E4E" : "#FFFFFF";
  const blockLeft = isOps ? "#0E303D" : "#E3EFF4";
  const blockRight = isOps ? "#0B2631" : "#D3E5EC";
  const textPrimary = isOps ? "#F0F8F8" : "#0B3547";
  const textMuted = isOps ? "#98BFC6" : "#426176";

  const visLabel =
    typeof visibilityMeters === "number" && Number.isFinite(visibilityMeters)
      ? `${Math.round(visibilityMeters)}m vis`
      : "live vis";
  const bufLabel =
    typeof bufferMins === "number" && Number.isFinite(bufferMins)
      ? `${bufferMins > 0 ? "+" : ""}${Math.round(bufferMins)}m`
      : "--";

  const rightStatusText = isOps
    ? `${activeStage}.live · synced · 3/3`
    : `${interchangeCode} transfer · ${bufLabel} buffer · monitoring`;

  const moduleBadges: Record<RelayStage, { title: string; badge: string; sub: string }> = {
    track: {
      title: "TRACK",
      badge: isOps ? "200" : "LIVE",
      sub: trainNo,
    },
    transfer: {
      title: "TRANSFER",
      badge: riskStatus === "AT_RISK" ? "RISK" : riskStatus,
      sub: `${interchangeCode} · ${bufLabel}`,
    },
    fallback: {
      title: "FALLBACK",
      badge: fallbackTrainNo ? "READY" : "STBY",
      sub: fallbackTrainNo ?? "Standby",
    },
  };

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
          <span className="hidden rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--action)] sm:inline-block">
            {isOps ? "RELAY BOARD" : "LIVE STATUS"}
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-mist)] px-2.5 py-1 text-[11px] font-semibold text-[var(--action)]">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
              style={{ backgroundColor: signalHex }}
            />
            <span
              className="relative inline-flex h-2 w-2 rounded-full"
              style={{ backgroundColor: signalHex }}
            />
          </span>
          Live telemetry
        </span>
      </div>

      {/* Isometric Circuit/Rail Relay SVG Canvas */}
      <div className="px-4 pt-4 sm:px-5" style={{ backgroundColor: canvasBg }}>
        <svg
          viewBox="0 0 640 284"
          className="mx-auto block h-auto w-full max-w-[780px]"
          role="img"
          aria-label="Isometric railway signal relay diagram"
        >
          <defs>
            <pattern id="isoGrid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke={isOps ? "#164656" : "#D6E8EE"}
                strokeWidth="0.6"
              />
            </pattern>
            <filter id="pulseGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle board grid */}
          <rect x="8" y="8" width="624" height="268" rx="12" fill="url(#isoGrid)" />

          {/* Left Trigger Track to Signal Box */}
          <path
            d="M 134 148 L 194 148"
            fill="none"
            stroke={strokeMain}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <motion.circle
            key={`in-${pulseSeq}`}
            r="4"
            fill={signalHex}
            filter="url(#pulseGlow)"
            initial={{ cx: 134, cy: 148, opacity: 1 }}
            animate={{ cx: 194, cy: 148, opacity: [1, 1, 0] }}
            transition={{ duration: 0.45, ease: "easeOut" }}
          />

          {/* Left Isometric Trigger Pad (DISPATCH / SCAN) */}
          <g
            role="button"
            tabIndex={0}
            aria-label={isOps ? "Dispatch telemetry pulse" : "Check live journey status"}
            onClick={() => firePulse()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                firePulse();
              }
            }}
            className="cursor-pointer outline-none"
          >
            {/* Isometric Base */}
            <polygon
              points="34,148 84,120 134,148 84,176"
              fill={blockTop}
              stroke={accentHex}
              strokeWidth="1.5"
            />
            <polygon
              points="34,148 84,176 84,192 34,164"
              fill={blockLeft}
              stroke={strokeMain}
              strokeWidth="1"
            />
            <polygon
              points="84,176 134,148 134,164 84,192"
              fill={blockRight}
              stroke={strokeMain}
              strokeWidth="1"
            />
            <circle cx="84" cy="138" r="3" fill={signalHex} />
            <text
              x="84"
              y="153"
              textAnchor="middle"
              fill={textPrimary}
              fontSize="10"
              fontWeight="700"
              style={{ fontFamily: "var(--kr-font-mono)" }}
            >
              {isOps ? "DISPATCH" : "CHECK"}
            </text>
          </g>

          {/* 3 Curved Isometric Relay Tracks */}
          {(["track", "transfer", "fallback"] as RelayStage[]).map((stageId) => {
            const d = TRACK_PATHS[stageId];
            const isSelected = activeStage === stageId;
            return (
              <g key={stageId}>
                <path
                  d={d}
                  fill="none"
                  stroke={isSelected ? accentHex : strokeMain}
                  strokeWidth={isSelected ? 3 : 2}
                  strokeDasharray={stageId === "fallback" ? "5 5" : undefined}
                  strokeLinecap="round"
                />
                {isSelected ? (
                  <motion.path
                    key={`${stageId}-flow-${pulseSeq}`}
                    d={d}
                    fill="none"
                    stroke={signalHex}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 1 }}
                    animate={{ pathLength: 1, opacity: [1, 0.9, 0.25] }}
                    transition={{ duration: 0.75, ease: "easeOut" }}
                    filter="url(#pulseGlow)"
                  />
                ) : null}
              </g>
            );
          })}

          {/* Central Elevated Hub Box (SIGNAL BOX) */}
          <g>
            {/* Isometric Shadow */}
            <polygon
              points="192,188 262,226 332,188 262,150"
              fill={isOps ? "rgba(0,0,0,0.32)" : "rgba(11,110,140,0.09)"}
            />
            {/* Top Face */}
            <polygon
              points="194,132 257,96 320,132 257,168"
              fill={blockTop}
              stroke={accentHex}
              strokeWidth="1.8"
            />
            {/* Left Face */}
            <polygon
              points="194,132 257,168 257,204 194,168"
              fill={blockLeft}
              stroke={strokeMain}
              strokeWidth="1.2"
            />
            {/* Right Face */}
            <polygon
              points="257,168 320,132 320,168 257,204"
              fill={blockRight}
              stroke={strokeMain}
              strokeWidth="1.2"
            />
            {/* Mini Ticker Screen */}
            <rect
              x="217"
              y="119"
              width="80"
              height="26"
              rx="5"
              fill={isOps ? "#061920" : "#EBF6F9"}
              stroke={accentHex}
              strokeWidth="1"
            />
            <text
              x="257"
              y="131"
              textAnchor="middle"
              fill={textPrimary}
              fontSize="9.5"
              fontWeight="700"
              style={{ fontFamily: "var(--kr-font-mono)" }}
            >
              {`${trainNo} → ${interchangeCode}`}
            </text>
            <text
              x="257"
              y="141"
              textAnchor="middle"
              fill={textMuted}
              fontSize="8"
              style={{ fontFamily: "var(--kr-font-mono)" }}
            >
              {isOps ? visLabel : "3 signals · live"}
            </text>
            {/* Status LED */}
            <circle cx="209" cy="166" r="3.5" fill={statusHex} filter="url(#pulseGlow)" />
            <text
              x="220"
              y="169"
              fill={textMuted}
              fontSize="8"
              fontWeight="700"
              style={{ fontFamily: "var(--kr-font-mono)" }}
            >
              {isOps ? "SIGNAL BOX" : "LIVE HUB"}
            </text>
          </g>

          {/* 3 Downstream Rail Terminal Modules */}
          {(
            [
              { id: "track" as RelayStage, y: 50 },
              { id: "transfer" as RelayStage, y: 120 },
              { id: "fallback" as RelayStage, y: 190 },
            ] as const
          ).map(({ id, y }) => {
            const isSelected = activeStage === id;
            const info = moduleBadges[id];
            return (
              <motion.g
                key={id}
                role="button"
                tabIndex={0}
                aria-label={`Select ${info.title} module`}
                onClick={() => firePulse(id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    firePulse(id);
                  }
                }}
                animate={{ y: isSelected ? -2 : 0 }}
                transition={{ type: "spring", stiffness: 280, damping: 22 }}
                className="cursor-pointer outline-none"
              >
                <rect
                  x="456"
                  y={y}
                  width="150"
                  height="56"
                  rx="10"
                  fill={blockTop}
                  stroke={isSelected ? accentHex : strokeMain}
                  strokeWidth={isSelected ? 2.2 : 1.2}
                />
                {/* LED dot */}
                <circle
                  cx="473"
                  cy={y + 20}
                  r="4"
                  fill={id === "transfer" ? statusHex : isSelected ? signalHex : strokeMain}
                />
                {/* Title */}
                <text
                  x="484"
                  y={y + 23}
                  fill={textPrimary}
                  fontSize="11"
                  fontWeight="700"
                  style={{ fontFamily: "var(--kr-font-mono)" }}
                >
                  {info.title}
                </text>
                {/* Badge pill */}
                <rect
                  x="552"
                  y={y + 10}
                  width="44"
                  height="18"
                  rx="9"
                  fill={isOps ? "#061920" : "#EBF6F9"}
                  stroke={isSelected ? accentHex : strokeMain}
                  strokeWidth="0.9"
                />
                <text
                  x="574"
                  y={y + 22}
                  textAnchor="middle"
                  fill={id === "transfer" ? statusHex : accentHex}
                  fontSize="9"
                  fontWeight="700"
                  style={{ fontFamily: "var(--kr-font-mono)" }}
                >
                  {info.badge}
                </text>
                {/* Subtext */}
                <text
                  x="470"
                  y={y + 42}
                  fill={textMuted}
                  fontSize="10"
                  style={{ fontFamily: "var(--kr-font-mono)" }}
                >
                  {info.sub}
                </text>
              </motion.g>
            );
          })}
        </svg>

        {/* Bottom 3 clean selector buttons */}
        <div
          className="grid grid-cols-3 gap-2 pb-4 pt-1"
          role="group"
          aria-label="Corridor relay stage selector"
        >
          {(["track", "transfer", "fallback"] as RelayStage[]).map((stageId) => {
            const isSelected = activeStage === stageId;
            return (
              <button
                key={stageId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => firePulse(stageId)}
                className={cn(
                  "cursor-pointer rounded-full border py-1.5 text-xs font-semibold capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--action)]"
                    : "border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]",
                )}
              >
                {stageId}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-2.5 text-[11px]">
        <span className="font-mono font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          {isOps ? "Click pad to dispatch pulse" : "Select a stage"}
        </span>
        <span className="font-mono font-semibold text-[var(--action)] tabular-telemetry">
          {rightStatusText}
        </span>
      </div>
    </section>
  );
}

