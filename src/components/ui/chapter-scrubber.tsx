import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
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

const STATUS_TICK: Record<RiskStatus, string> = {
  SAFE: "bg-[#16A34A]",
  AT_RISK: "bg-[#D97706]",
  CRITICAL: "bg-destructive",
};

export function ChapterScrubber({
  items,
  activeIndex,
  onSelect,
  ariaLabel = "Journey checkpoint scrubber",
  className,
}: ChapterScrubberProps) {
  const reduce = useReducedMotion() ?? false;
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const focalIndex = hoveredIndex ?? activeIndex;
  const activeItem = items[activeIndex] ?? items[0];

  if (!activeItem) return null;

  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6", className)}>
      <div
        role="listbox"
        aria-label={ariaLabel}
        className="flex flex-row gap-1.5 overflow-x-auto py-1 sm:flex-col sm:overflow-visible"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          const distance = Math.abs(focalIndex - idx);
          const tickWidth = reduce
            ? isActive
              ? 36
              : 18
            : distance === 0
              ? 40
              : distance === 1
                ? 28
                : distance === 2
                  ? 20
                  : 14;

          const activeColor = item.status ? STATUS_TICK[item.status] : "bg-accent";

          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isActive}
              aria-label={`${item.time} ${item.title}`}
              onMouseEnter={() => setHoveredIndex(idx)}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
              onClick={() => onSelect(idx)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                  e.preventDefault();
                  onSelect(Math.min(items.length - 1, idx + 1));
                } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  onSelect(Math.max(0, idx - 1));
                }
              }}
              className="group flex h-5 items-center gap-2 rounded-sm px-1 text-left focus-visible:outline-2 focus-visible:outline-ring"
            >
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ width: tickWidth }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 420, damping: 30, mass: 0.5 }
                }
                className={cn(
                  "block h-[3px] rounded-full transition-colors",
                  isActive
                    ? activeColor
                    : distance === 0
                      ? "bg-ring"
                      : "bg-input group-hover:bg-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "hidden font-mono text-[11px] font-medium tabular-telemetry sm:inline-block",
                  isActive ? "text-foreground" : "text-muted-foreground/75 group-hover:text-foreground",
                )}
              >
                {item.time}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 rounded-[12px] border border-border bg-secondary p-4 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.65)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-ring tabular-telemetry">
            {activeItem.time}
          </span>
          {activeItem.badge ? (
            <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground tabular-telemetry">
              {activeItem.badge}
            </span>
          ) : null}
        </div>
        <h4 className="mt-1.5 font-[family-name:var(--kr-font-display)] text-base font-semibold text-foreground">
          {activeItem.title}
        </h4>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {activeItem.detail}
        </p>
      </div>
    </div>
  );
}
