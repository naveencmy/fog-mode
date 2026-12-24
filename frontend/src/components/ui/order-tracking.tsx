import { CheckCircle2, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface OrderTrackingStep {
  name: string;
  timestamp: string;
  isCompleted: boolean;
  isCurrent?: boolean;
  tone?: "safe" | "at_risk" | "critical";
}

export interface OrderTrackingProps {
  steps: OrderTrackingStep[];
  className?: string;
}

export function OrderTracking({ steps, className }: OrderTrackingProps) {
  return (
    <div className={cn("w-full space-y-0", className)}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const tone = step.tone ?? "safe";
        const ringBorder =
          tone === "critical"
            ? "border-red-500 bg-red-50"
            : tone === "at_risk"
            ? "border-amber-500 bg-amber-50"
            : "border-[#0E7490] bg-sky-50";
        const dotColor =
          tone === "critical"
            ? "bg-red-500"
            : tone === "at_risk"
            ? "bg-amber-500"
            : "bg-[#0E7490]";
        const pulseColor =
          tone === "critical"
            ? "bg-red-400/50"
            : tone === "at_risk"
            ? "bg-amber-400/50"
            : "bg-sky-400/50";

        return (
          <div
            key={`${step.name}-${index}`}
            className="relative flex gap-3 pb-4 last:pb-1"
          >
            {!isLast && (
              <div
                aria-hidden="true"
                className={cn(
                  "absolute left-[9px] top-6 bottom-0 w-[2px] rounded-full transition-colors",
                  step.isCompleted
                    ? "bg-[#0E7490]"
                    : step.isCurrent && tone === "at_risk"
                    ? "bg-amber-300"
                    : step.isCurrent && tone === "critical"
                    ? "bg-red-300"
                    : "bg-slate-200"
                )}
              />
            )}
            <div className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white">
              {step.isCurrent ? (
                <span className="relative flex h-5 w-5 items-center justify-center">
                  <span
                    className={cn(
                      "absolute inline-flex h-full w-full animate-ping rounded-full",
                      pulseColor
                    )}
                  />
                  <span
                    className={cn(
                      "relative flex h-4 w-4 items-center justify-center rounded-full border-2",
                      ringBorder
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", dotColor)} />
                  </span>
                </span>
              ) : step.isCompleted ? (
                <CheckCircle2 className="h-5 w-5 text-[#0E7490]" />
              ) : (
                <Circle className="h-4 w-4 text-slate-300" />
              )}
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p
                  className={cn(
                    "text-sm font-semibold leading-snug",
                    step.isCurrent || step.isCompleted
                      ? "text-slate-900"
                      : "text-slate-600"
                  )}
                >
                  {step.name}
                </p>
                {step.timestamp && (
                  <span
                    className={cn(
                      "text-xs font-medium",
                      step.isCurrent && tone === "at_risk"
                        ? "text-amber-700"
                        : step.isCurrent && tone === "critical"
                        ? "text-red-700"
                        : "text-slate-500"
                    )}
                  >
                    {step.timestamp}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default OrderTracking;
