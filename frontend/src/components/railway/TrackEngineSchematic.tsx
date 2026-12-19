import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface TrackEngineSchematicProps {
  train1: string;
  train2: string;
  station: string;
  status: RiskStatus;
  fogVelocityKmh?: number | null;
  transferMinutes?: number | null;
  className?: string;
}

const ASPECT_STYLE: Record<
  RiskStatus,
  { color: string; label: string }
> = {
  SAFE: {
    color: "var(--kr-safe)",
    label: "Clear aspect",
  },
  AT_RISK: {
    color: "var(--kr-at-risk)",
    label: "Caution aspect",
  },
  CRITICAL: {
    color: "var(--kr-critical)",
    label: "Hold / fallback",
  },
};

export function TrackEngineSchematic({
  train1,
  train2,
  station,
  status,
  fogVelocityKmh,
  transferMinutes,
  className,
}: TrackEngineSchematicProps) {
  const reduce = useReducedMotion() ?? false;
  const aspect = ASPECT_STYLE[status];

  return (
    <div
      className={cn(
        "rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4",
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: aspect.color }}
            aria-hidden="true"
          />
          <span className="font-semibold text-[var(--text)]">
            {aspect.label}
          </span>
        </div>
        <span className="text-[var(--text-muted)]">
          Switch:{" "}
          <strong className="font-mono font-semibold text-[var(--text)] tabular-telemetry">
            {station}
          </strong>
          {typeof fogVelocityKmh === "number" ? (
            <span className="font-mono tabular-telemetry"> · {fogVelocityKmh} km/h</span>
          ) : null}
        </span>
      </div>

      <svg
        viewBox="0 0 640 132"
        className="block h-auto w-full"
        role="img"
        aria-label={`Railway track schematic from Train ${train1} through ${station} to Train ${train2}`}
      >
        <defs>
          <linearGradient id="kr-headlamp" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Main line sleeper ties (y = 84..96) */}
        <g opacity="0.55">
          {Array.from({ length: 30 }, (_, i) => (
            <rect
              key={i}
              x={16 + i * 21}
              y={84}
              width="6"
              height="14"
              rx="1.5"
              fill="var(--border)"
            />
          ))}
        </g>

        {/* Main line rails */}
        <line x1="12" y1="86" x2="628" y2="86" stroke="var(--text-muted)" strokeWidth="2.2" strokeOpacity="0.7" />
        <line x1="12" y1="93" x2="628" y2="93" stroke="var(--border)" strokeWidth="2.2" />

        {/* Upper turnout platform rail for Train 2 (y = 62) */}
        <line x1="418" y1="62" x2="628" y2="62" stroke="var(--text-muted)" strokeWidth="2" strokeOpacity="0.6" />
        <path
          d="M 278 86 C 325 86, 360 62, 418 62"
          fill="none"
          stroke={status === "CRITICAL" ? "var(--kr-critical)" : "var(--accent)"}
          strokeWidth="2.2"
          strokeDasharray="6 4"
        />

        {/* Inbound Locomotive Engine (Train 1) seated cleanly on main rail y=86 */}
        <motion.g
          initial={false}
          animate={reduce ? { x: 0 } : { x: [0, 8, 0] }}
          transition={
            reduce ? { duration: 0 } : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
          }
        >
          <polygon points="154,66 226,56 226,82 154,74" fill="url(#kr-headlamp)" />

          {/* Main engine body */}
          <rect
            x="36"
            y="48"
            width="102"
            height="32"
            rx="6"
            fill="var(--surface)"
            stroke="var(--text)"
            strokeWidth="1.5"
          />
          {/* Aerodynamic cab nose */}
          <path
            d="M134 48 L154 61 L154 80 L134 80 Z"
            fill="var(--surface-mist)"
            stroke="var(--text)"
            strokeWidth="1.5"
          />
          <rect x="136" y="57" width="11" height="8" rx="1.5" fill="var(--accent)" fillOpacity="0.85" />
          {/* Pantograph */}
          <path d="M72 48 L84 34 L96 48 M78 34 H90" stroke="var(--text-muted)" strokeWidth="1.5" fill="none" />
          {/* Wheels aligned on y=86 rail */}
          <circle cx="56" cy="81" r="4.5" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="80" cy="81" r="4.5" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="114" cy="81" r="4.5" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="138" cy="81" r="4.5" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />

          <text
            x="85"
            y="68"
            textAnchor="middle"
            fill="var(--text)"
            fontSize="11"
            fontWeight="700"
            style={{ fontFamily: "var(--kr-font-mono)", fontVariantNumeric: "tabular-nums" }}
          >
            T1 · {train1}
          </text>
        </motion.g>

        {/* Interchange Signal Mast */}
        <g>
          <line x1="320" y1="22" x2="320" y2="86" stroke="var(--text-muted)" strokeWidth="2.2" />
          <rect
            x="311"
            y="16"
            width="18"
            height="34"
            rx="6"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <circle cx="320" cy="26" r="4" fill={status === "CRITICAL" ? "var(--kr-critical)" : "var(--surface-mist)"} />
          <circle cx="320" cy="35" r="4" fill={status === "AT_RISK" ? "var(--kr-at-risk)" : "var(--surface-mist)"} />
          <circle cx="320" cy="44" r="4" fill={status === "SAFE" ? "var(--kr-safe)" : "var(--surface-mist)"} />
          <text
            x="320"
            y="116"
            textAnchor="middle"
            fill="var(--text)"
            fontSize="11"
            fontWeight="700"
            style={{ fontFamily: "var(--kr-font-sans)", fontVariantNumeric: "tabular-nums" }}
          >
            {station}
            {typeof transferMinutes === "number" ? ` (${transferMinutes}m walk)` : ""}
          </text>
        </g>

        {/* Connecting Train 2 seated cleanly on upper turnout rail y=62 */}
        <g>
          <rect
            x="458"
            y="24"
            width="136"
            height="32"
            rx="6"
            fill="var(--surface)"
            stroke="var(--action)"
            strokeWidth="1.5"
          />
          <rect x="468" y="30" width="18" height="7" rx="1.5" fill="var(--surface-mist)" stroke="var(--border)" strokeWidth="0.75" />
          <rect x="492" y="30" width="18" height="7" rx="1.5" fill="var(--surface-mist)" stroke="var(--border)" strokeWidth="0.75" />
          <rect x="516" y="30" width="18" height="7" rx="1.5" fill="var(--surface-mist)" stroke="var(--border)" strokeWidth="0.75" />
          <circle cx="478" cy="57.5" r="4" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="508" cy="57.5" r="4" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="546" cy="57.5" r="4" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <circle cx="574" cy="57.5" r="4" fill="var(--surface)" stroke="var(--text-muted)" strokeWidth="2" />
          <text
            x="526"
            y="49"
            textAnchor="middle"
            fill="var(--text)"
            fontSize="10.5"
            fontWeight="700"
            style={{ fontFamily: "var(--kr-font-mono)", fontVariantNumeric: "tabular-nums" }}
          >
            T2 · {train2}
          </text>
        </g>
      </svg>
    </div>
  );
}
