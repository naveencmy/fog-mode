import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type TelemetryStage = "track" | "transfer" | "fallback";

export interface LiveCorridorTelemetryProps {
  activeStage?: TelemetryStage;
  statusText?: string;
  trainNumber?: string;
  interchangeCode?: string;
  delayMinutes?: number | null;
  onStageChange?: (stage: TelemetryStage) => void;
  className?: string;
}

const STAGES: Array<{
  id: TelemetryStage;
  label: string;
  percent: number;
  ariaLabel: string;
}> = [
  { id: "track", label: "Track", percent: 14, ariaLabel: "Show Track telemetry stage" },
  { id: "transfer", label: "Transfer", percent: 50, ariaLabel: "Show Transfer telemetry stage" },
  { id: "fallback", label: "Fallback", percent: 86, ariaLabel: "Show Fallback telemetry stage" },
];

export function LiveCorridorTelemetry({
  activeStage,
  statusText,
  trainNumber = "13352",
  interchangeCode = "MAS",
  delayMinutes = 0,
  onStageChange,
  className,
}: LiveCorridorTelemetryProps) {
  const [internalStage, setInternalStage] = useState<TelemetryStage>(activeStage ?? "track");
  const [autoCycle, setAutoCycle] = useState(true);

  const stage = activeStage ?? internalStage;

  useEffect(() => {
    if (activeStage) setInternalStage(activeStage);
  }, [activeStage]);

  useEffect(() => {
    if (!autoCycle || activeStage !== undefined) return;
    const order: TelemetryStage[] = ["track", "transfer", "fallback"];
    const timer = window.setInterval(() => {
      setInternalStage((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [autoCycle, activeStage]);

  const currentMeta = STAGES.find((s) => s.id === stage) ?? STAGES[0];
  const delayNum = typeof delayMinutes === "number" && Number.isFinite(delayMinutes) ? Math.round(delayMinutes) : 0;

  const computedReadout =
    statusText ??
    (stage === "track"
      ? `200 OK · ${trainNumber} ${delayNum > 0 ? `+${delayNum}m delay` : "on time"}`
      : stage === "transfer"
        ? `FOG_CHECK · ${interchangeCode} ${delayNum > 0 ? `+${delayNum}m buffer` : "clear"}`
        : "FALLBACK · Alt route ready");

  const handleSelectStage = (next: TelemetryStage) => {
    setAutoCycle(false);
    setInternalStage(next);
    onStageChange?.(next);
  };

  return (
    <section
      aria-label="Live Corridor Telemetry"
      className={cn(
        "rounded-[16px] border border-[#D9EAF0] bg-[#FFFFFF] p-5 shadow-[0_8px_24px_-12px_rgba(11,110,140,0.16)]",
        className,
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3EFF4] pb-3.5">
        <h3 className="text-[15px] font-bold tracking-tight text-[#0B3547]">
          Live Corridor Telemetry
        </h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoCycle((v) => !v)}
            aria-pressed={autoCycle}
            className="cursor-pointer rounded-full border border-[#CFE3EA] bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-medium text-[#0E6B84] transition-colors hover:bg-[#EBF6F9]"
          >
            {autoCycle ? "Auto" : "Manual"}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF6F9] px-2.5 py-1 text-[11px] font-semibold text-[#0E6B84]">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#14B8C4] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#14B8C4]" />
            </span>
            Live telemetry
          </span>
        </div>
      </div>

      {/* Inner ice-blue track canvas */}
      <div className="relative mt-4 rounded-[12px] border border-[#CFE3EA] bg-[#EEF6F9] px-5 pt-12 pb-8">
        {/* Horizontal single-track line + active segment */}
        <div className="relative h-10 w-full">
          <div
            className="absolute inset-x-[14%] top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-[#BFD9E2]"
            aria-hidden="true"
          />
          <motion.div
            className="absolute left-[14%] top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#14B8C4]"
            initial={false}
            animate={{ width: `${Math.max(0, currentMeta.percent - 14)}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            aria-hidden="true"
          />

          {/* 3 Signal Station Nodes */}
          {STAGES.map((node) => {
            const isActive = node.id === stage;
            return (
              <button
                key={node.id}
                type="button"
                aria-label={node.ariaLabel}
                onClick={() => handleSelectStage(node.id)}
                style={{ left: `${node.percent}%` }}
                className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer focus:outline-none"
              >
                {/* Signal-post vertical tick */}
                <span
                  aria-hidden="true"
                  className="mx-auto mb-1 block h-2.5 w-[2px] rounded-full bg-[#0B6E8C]/50"
                />
                {/* Ripple ring when active */}
                {isActive ? (
                  <motion.span
                    key={`${node.id}-ripple`}
                    initial={{ scale: 0.7, opacity: 0.85 }}
                    animate={{ scale: 2.1, opacity: 0 }}
                    transition={{ duration: 0.9, ease: "easeOut" }}
                    className="pointer-events-none absolute top-[12px] left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-[#14B8C4]"
                  />
                ) : null}
                {/* Hollow cyan circle node */}
                <span
                  className={cn(
                    "block h-4 w-4 rounded-full border-2 bg-[#FFFFFF] transition-transform",
                    isActive
                      ? "scale-110 border-[#0B6E8C] shadow-[0_0_0_3px_rgba(20,184,196,0.22)]"
                      : "border-[#14B8C4] group-hover:scale-105",
                  )}
                />
              </button>
            );
          })}

          {/* Gliding Train Carriage Icon + Floating Status Tooltip */}
          <motion.div
            initial={false}
            animate={{ left: `${currentMeta.percent}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-[88%]"
          >
            {/* Floating status readout */}
            <div className="mb-1.5 whitespace-nowrap rounded-full border border-[#CFE3EA] bg-[#FFFFFF] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0B6E8C] shadow-xs">
              {computedReadout}
            </div>
            {/* Rounded vector train carriage icon */}
            <svg
              width="38"
              height="22"
              viewBox="0 0 38 22"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="mx-auto block drop-shadow-[0_2px_4px_rgba(11,110,140,0.18)]"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="3"
                width="34"
                height="13"
                rx="4"
                fill="#FFFFFF"
                stroke="#0B6E8C"
                strokeWidth="2"
              />
              <rect x="7" y="6.5" width="7" height="4.5" rx="1" fill="#14B8C4" fillOpacity="0.35" />
              <rect x="17" y="6.5" width="7" height="4.5" rx="1" fill="#14B8C4" fillOpacity="0.35" />
              <rect x="27" y="6.5" width="5" height="4.5" rx="1" fill="#0B6E8C" fillOpacity="0.25" />
              <circle cx="10.5" cy="18" r="2.6" fill="#0B3547" />
              <circle cx="27.5" cy="18" r="2.6" fill="#0B3547" />
            </svg>
          </motion.div>
        </div>

        {/* Station captions */}
        <div className="mt-1 flex items-center justify-between px-[8%] font-mono text-[10px] font-semibold text-[#426176]">
          <span>{trainNumber}</span>
          <span>{interchangeCode}</span>
          <span>Backup</span>
        </div>
      </div>

      {/* Bottom 3 equal-width flat pill controls */}
      <div className="mt-4 grid grid-cols-3 gap-2.5" role="group" aria-label="Corridor telemetry stages">
        {STAGES.map((btn) => {
          const isActive = btn.id === stage;
          return (
            <button
              key={btn.id}
              type="button"
              aria-label={btn.ariaLabel}
              aria-pressed={isActive}
              onClick={() => handleSelectStage(btn.id)}
              className={cn(
                "cursor-pointer rounded-full border py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14B8C4]",
                isActive
                  ? "border-[#0B6E8C] bg-[#EBF6F9] text-[#0B6E8C]"
                  : "border-transparent bg-[#EBF6F9] text-[#426176] hover:bg-[#D8EDF3] hover:text-[#0B6E8C]",
              )}
            >
              {btn.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

