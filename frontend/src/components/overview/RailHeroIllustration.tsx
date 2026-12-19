import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface RailHeroIllustrationProps {
  telemetryBadge?: string;
}

export function RailHeroIllustration({
  telemetryBadge = "Live telemetry",
}: RailHeroIllustrationProps) {
  const reduce = useReducedMotion() ?? false;

  return (
    <div className="flex flex-col gap-3.5 rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)] sm:p-5">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3 text-xs">
        <span className="font-semibold text-[var(--text)]">Live Corridor Telemetry</span>
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]">
          {telemetryBadge}
        </span>
      </div>
      <div className="relative overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
        <svg
          viewBox="0 0 540 168"
          className="block h-auto w-full"
          role="img"
          aria-label="Live railway corridor telemetry illustration"
        >
          <line x1="70" y1="96" x2="470" y2="96" stroke="var(--border)" strokeWidth="4" strokeLinecap="round" />
          {[70, 270, 470].map((x) => (
            <g key={x}>
              <line x1={x} y1="78" x2={x} y2="114" stroke="var(--text-muted)" strokeWidth="2" />
              <circle cx={x} cy="96" r="7" fill="var(--surface)" stroke="var(--accent)" strokeWidth="3" />
            </g>
          ))}
          <motion.g
            animate={reduce ? undefined : { x: [0, 86, 172] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          >
            <rect x="62" y="70" width="34" height="42" rx="8" fill="var(--surface)" stroke="var(--action)" strokeWidth="2" />
            <circle cx="72" cy="114" r="5" fill="var(--action)" />
            <circle cx="86" cy="114" r="5" fill="var(--action)" />
          </motion.g>
        </svg>
      </div>
      <div className={cn("grid grid-cols-3 gap-2", "text-center")}>
        {["Track", "Transfer", "Fallback"].map((label) => (
          <div key={label} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-mist)] px-2 py-2 text-[11px] text-[var(--text-muted)]">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
