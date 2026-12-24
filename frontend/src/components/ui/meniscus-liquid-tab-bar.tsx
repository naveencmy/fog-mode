import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface MeniscusTabItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

export interface MeniscusTabBarProps {
  tabs: MeniscusTabItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  theme?: "light" | "dark";
  className?: string;
}

export function MeniscusTabBar({
  tabs,
  activeTab,
  onTabChange,
  theme = "light",
  className,
}: MeniscusTabBarProps) {
  const trackRef = React.useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === activeTab)
  );
  const count = Math.max(1, tabs.length);

  const selectFromPointer = React.useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
      const idx = Math.min(count - 1, Math.floor((relX / rect.width) * count));
      const target = tabs[idx];
      if (target && target.id !== activeTab) {
        onTabChange(target.id);
      }
    },
    [count, tabs, activeTab, onTabChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    selectFromPointer(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    selectFromPointer(e.clientX);
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const isLight = theme === "light";
  const slotPercent = 100 / count;
  const centerPercent = activeIndex * slotPercent + slotPercent / 2;

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="tablist"
      aria-label="Primary navigation"
      className={cn(
        "relative flex h-16 w-full max-w-[360px] touch-none select-none items-center rounded-2xl border px-4 backdrop-blur-md shadow-[0_8px_30px_rgba(15,23,42,0.12)]",
        isLight
          ? "border-sky-200/80 bg-white/95 text-slate-700"
          : "border-slate-700/80 bg-slate-900/95 text-slate-200",
        className
      )}
    >
      <div ref={trackRef} className="relative flex h-full w-full items-center">
        {/* Meniscus Socket + Rising Glowing Bead */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 flex flex-col items-center"
          initial={false}
          animate={{ left: `${centerPercent}%` }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          style={{ width: 64, transform: "translateX(-50%)" }}
        >
          <svg
            viewBox="0 0 64 20"
            className="block h-[16px] w-[64px]"
            preserveAspectRatio="none"
          >
            <path
              d="M0,0 C15,0 18,17 32,17 C46,17 49,0 64,0 Z"
              fill={isLight ? "#E0F2FE" : "#0F172A"}
            />
          </svg>
          <motion.div
            layoutId="meniscus-rising-bead"
            className={cn(
              "-mt-7 flex h-10 w-10 items-center justify-center rounded-full border-2 shadow-md",
              isLight
                ? "border-white bg-gradient-to-b from-[#00B4D8] to-[#0096C7] text-white shadow-[0_6px_16px_rgba(0,180,216,0.42)]"
                : "border-slate-900 bg-gradient-to-b from-cyan-400 to-teal-500 text-slate-950 shadow-[0_6px_16px_rgba(34,211,238,0.45)]"
            )}
          >
            {tabs[activeIndex]?.icon}
          </motion.div>
        </motion.div>

        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={tab.label}
              onClick={(e) => {
                e.stopPropagation();
                onTabChange(tab.id);
              }}
              className={cn(
                "relative z-10 flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center rounded-xl transition-colors",
                isActive
                  ? isLight
                    ? "text-[#0096C7]"
                    : "text-cyan-300"
                  : isLight
                  ? "text-slate-500 hover:text-slate-800"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              {isActive ? (
                <span className="mt-7 text-[10px] font-bold tracking-tight leading-none">
                  {tab.label}
                </span>
              ) : (
                <span className="flex h-5 w-5 items-center justify-center">
                  {tab.icon}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default MeniscusTabBar;
