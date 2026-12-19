import { motion, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface ScrubberItem {
  id: string;
  time: string;
  title: string;
  detail: string;
  badge?: string;
  status?: RiskStatus;
}

export interface ChapterScrubberProps {
  items: ScrubberItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
  ariaLabel?: string;
  className?: string;
}

const STATUS_NODE: Record<RiskStatus, string> = {
  SAFE: "border-[var(--kr-safe)] bg-[var(--kr-safe)]",
  AT_RISK: "border-[var(--kr-at-risk)] bg-[var(--kr-at-risk)]",
  CRITICAL: "border-[var(--kr-critical)] bg-[var(--kr-critical)]",
};

export function ChapterScrubber({
  items,
  activeIndex,
  onSelect,
  ariaLabel = "Journey checkpoint scrubber",
  className,
}: ChapterScrubberProps) {
  const reduce = useReducedMotion() ?? false;
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeItem = items[activeIndex] ?? items[0];

  if (!activeItem) return null;

  const moveFocus = (nextIdx: number) => {
    onSelect(nextIdx);
    buttonRefs.current[nextIdx]?.focus();
  };

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {/* Horizontal Timeline Rail */}
      <div
        role="listbox"
        aria-label={ariaLabel}
        aria-orientation="horizontal"
        className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-2"
      >
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          const isLast = idx === items.length - 1;
          const nodeStyle = item.status
            ? STATUS_NODE[item.status]
            : "border-[var(--action)] bg-[var(--action)]";

          return (
            <div key={item.id} className="relative flex flex-col items-start sm:items-center">
              {/* Horizontal rail connector between checkpoint nodes on sm+ */}
              {!isLast ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-[18px] left-1/2 hidden h-px w-full bg-[var(--border)] sm:block"
                />
              ) : null}

              <button
                ref={(el) => {
                  buttonRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isActive}
                aria-label={`${item.time} ${item.title}`}
                onClick={() => onSelect(idx)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                    e.preventDefault();
                    moveFocus(Math.min(items.length - 1, idx + 1));
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                    e.preventDefault();
                    moveFocus(Math.max(0, idx - 1));
                  }
                }}
                className={cn(
                  "group relative z-10 flex w-full cursor-pointer flex-col items-start gap-1.5 rounded-[10px] p-2 text-left transition-colors sm:items-center sm:text-center",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                  isActive
                    ? "bg-[var(--surface-mist)]/75"
                    : "hover:bg-[var(--surface-subtle)]",
                )}
              >
                <span className="flex items-center justify-center">
                  <motion.span
                    aria-hidden="true"
                    initial={false}
                    animate={{ scale: isActive && !reduce ? 1.15 : 1 }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 420, damping: 28, mass: 0.5 }
                    }
                    className={cn(
                      "block h-3.5 w-3.5 rounded-full border-2 transition-colors",
                      isActive
                        ? cn(nodeStyle, "ring-4 ring-[var(--surface-mist)]")
                        : "border-[var(--border)] bg-[var(--surface)] group-hover:border-[var(--text-muted)]",
                    )}
                  />
                </span>

                <span
                  className={cn(
                    "font-mono text-xs font-semibold tabular-telemetry",
                    isActive ? "text-[var(--action)]" : "text-[var(--text-muted)] group-hover:text-[var(--text)]",
                  )}
                >
                  {item.time}
                </span>

                <span
                  className={cn(
                    "line-clamp-1 text-xs font-medium",
                    isActive ? "text-[var(--text)]" : "text-[var(--text-muted)]",
                  )}
                >
                  {item.title}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Active Checkpoint Detail Panel */}
      <div className="rounded-[var(--kr-radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-[var(--action)] tabular-telemetry">
            {activeItem.time}
          </span>
          {activeItem.badge ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text)] tabular-nums">
              {activeItem.badge}
            </span>
          ) : null}
        </div>
        <h4 className="mt-1.5 font-[family-name:var(--kr-font-display)] text-base font-semibold text-[var(--text)]">
          {activeItem.title}
        </h4>
        <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">
          {activeItem.detail}
        </p>
      </div>
    </div>
  );
}
