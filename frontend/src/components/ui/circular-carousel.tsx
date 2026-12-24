import * as React from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CarouselItem {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  badge?: string;
  meta?: string;
  actionLabel?: string;
  onSelect?: () => void;
}

export interface CircularCarouselProps {
  items: CarouselItem[];
  autoPlay?: boolean;
  intervalMs?: number;
  className?: string;
}

export function CircularCarousel({
  items,
  autoPlay = false,
  intervalMs = 5000,
  className,
}: CircularCarouselProps) {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [radiusX, setRadiusX] = React.useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? 120 : 210
  );

  React.useEffect(() => {
    const updateRadius = () => {
      setRadiusX(window.innerWidth < 640 ? 120 : 210);
    };
    updateRadius();
    window.addEventListener("resize", updateRadius);
    return () => window.removeEventListener("resize", updateRadius);
  }, []);

  React.useEffect(() => {
    if (activeIndex >= items.length) {
      setActiveIndex(0);
    }
  }, [items.length, activeIndex]);

  React.useEffect(() => {
    if (!autoPlay || items.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [autoPlay, intervalMs, items.length]);

  if (items.length === 0) return null;

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % items.length);
  };

  return (
    <div className={cn("w-full select-none", className)}>
      <div className="relative mx-auto flex h-[192px] sm:h-[205px] w-full items-center justify-center overflow-hidden">
        {items.map((item, idx) => {
          const total = items.length;
          let offset = idx - activeIndex;
          if (offset > total / 2) offset -= total;
          if (offset < -total / 2) offset += total;

          const angle = (offset / Math.max(total, 3)) * Math.PI * 1.1;
          const x = Math.sin(angle) * radiusX;
          const scale = offset === 0 ? 1 : Math.max(0.78, 1 - Math.abs(offset) * 0.14);
          const opacity = offset === 0 ? 1 : Math.max(0.35, 1 - Math.abs(offset) * 0.35);
          const zIndex = 20 - Math.abs(offset);
          const isCenter = offset === 0;

          return (
            <motion.div
              key={item.id}
              initial={false}
              animate={{
                x,
                scale,
                opacity,
                zIndex,
              }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              onClick={() => {
                if (!isCenter) setActiveIndex(idx);
              }}
              style={{ zIndex }}
              className={cn(
                "absolute w-[calc(100%-8px)] sm:w-[320px] rounded-2xl border p-4 shadow-sm transition-colors",
                isCenter
                  ? "border-[#0E7490]/40 bg-white text-slate-900 shadow-md"
                  : "cursor-pointer border-slate-200/80 bg-slate-50/95 text-slate-700"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug text-slate-900">
                    {item.title}
                  </p>
                  {item.subtitle && (
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {item.subtitle}
                    </p>
                  )}
                </div>
                {item.badge && (
                  <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-[#0E7490] border border-sky-200/80">
                    {item.badge}
                  </span>
                )}
              </div>

              {item.description && (
                <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                  {item.description}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="truncate text-[11px] font-medium text-slate-500">
                  {item.meta ?? ""}
                </span>
                {item.onSelect && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      item.onSelect?.();
                    }}
                    className="shrink-0 rounded-lg bg-[#0E7490] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0B5E75] transition-colors"
                  >
                    {item.actionLabel ?? "Select"}
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {items.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous option"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Go to option ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  idx === activeIndex ? "w-5 bg-[#0E7490]" : "w-1.5 bg-slate-300"
                )}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next option"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default CircularCarousel;
