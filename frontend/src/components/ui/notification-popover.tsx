import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { RiskStatus } from "@/types/api";

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  tone?: "info" | "warning" | "critical";
  rightSlot?: ReactNode;
}

export interface NotificationPopoverProps {
  stationName: string;
  status: RiskStatus;
  notifications: NotificationItem[];
  onMarkAllRead?: () => void;
  onMarkAsRead?: (id: string) => void;
  onOpenTimeline?: () => void;
  className?: string;
}

export function NotificationPopover({
  stationName,
  status,
  notifications,
  onMarkAllRead,
  onMarkAsRead,
  onOpenTimeline,
  className,
}: NotificationPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  const items = notifications.map((n) => ({
    ...n,
    read: n.read || readIds.has(n.id),
  }));
  const unreadCount = items.filter((n) => !n.read).length;

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const statusDotColor =
    status === "CRITICAL"
      ? "bg-rose-500"
      : status === "AT_RISK"
        ? "bg-amber-500"
        : "bg-emerald-500";

  const handleMarkAll = () => {
    setReadIds(new Set(items.map((n) => n.id)));
    onMarkAllRead?.();
  };

  const handleRowClick = (id: string) => {
    setReadIds((prev) => new Set(prev).add(id));
    onMarkAsRead?.(id);
  };

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      {/* Custom Frosted Pill Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="flex cursor-pointer items-center gap-2 rounded-full border border-white/70 bg-white/90 px-3.5 py-2 text-slate-900 shadow-[0_8px_28px_rgba(15,23,42,0.16)] backdrop-blur-md transition-transform hover:scale-[1.02] active:scale-[0.98]"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span
            className={cn(
              "absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping",
              statusDotColor,
            )}
          />
          <span className={cn("relative inline-flex h-2 w-2 rounded-full", statusDotColor)} />
        </span>

        <span className="whitespace-nowrap text-xs font-semibold tracking-tight text-slate-900">
          {stationName}
        </span>

        {unreadCount > 0 && (
          <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#00B4D8] text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}

        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200",
            isOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {/* Frosted Popover Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="dialog"
            aria-label={`${stationName} live alerts`}
            initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.96 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 360, damping: 28 }
            }
            className="absolute left-0 mt-2 w-[300px] overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 text-slate-900 shadow-[0_16px_40px_rgba(15,23,42,0.18)] backdrop-blur-xl sm:w-[340px]"
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900">{stationName}</h3>
                <p className="text-[11px] text-slate-500">Live station &amp; transfer alerts</p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAll}
                  className="cursor-pointer text-[11px] font-semibold text-[#00B4D8] hover:text-[#0096C7]"
                >
                  Mark all read
                </button>
              )}
            </div>

            <div className="max-h-80 divide-y divide-slate-200/70 overflow-y-auto">
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleRowClick(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleRowClick(item.id);
                    }
                  }}
                  className="flex cursor-pointer items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-100/80"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      {!item.read && (
                        <span
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            item.tone === "critical" ? "bg-[#E63946]" : "bg-[#00B4D8]",
                          )}
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                    <p className="text-[10px] font-medium text-slate-400">{item.timestamp}</p>
                  </div>
                  {item.rightSlot ? <div className="shrink-0">{item.rightSlot}</div> : null}
                </div>
              ))}
            </div>

            {onOpenTimeline && (
              <div className="border-t border-slate-200/70 bg-slate-50/70 px-4 py-2.5 text-right">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenTimeline();
                  }}
                  className="cursor-pointer text-xs font-semibold text-[#00B4D8] transition-colors hover:text-[#0096C7]"
                >
                  Open Timeline →
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default NotificationPopover;

