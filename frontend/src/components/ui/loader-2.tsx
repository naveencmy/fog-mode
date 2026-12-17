import { TrainFront } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Loader2Props {
  size?: "sm" | "md" | "lg";
  label?: string;
  showTrain?: boolean;
  className?: string;
}

export function Component({
  size = "md",
  label,
  showTrain = true,
  className,
}: Loader2Props) {
  const isSmall = size === "sm";

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label ?? "Loading railway telemetry"}
      className={cn(
        "inline-flex flex-col items-center justify-center",
        isSmall ? "flex-row gap-2" : "gap-3",
        className,
      )}
    >
      <span
        className={cn(
          "inline-flex items-center justify-center",
          isSmall ? "gap-1.5" : "gap-4",
        )}
      >
        {showTrain ? (
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex items-center justify-center rounded-[8px] border border-accent/50 bg-secondary text-primary",
              isSmall ? "h-5 w-5 rounded-[6px]" : "h-9 w-9",
            )}
          >
            <TrainFront className={isSmall ? "h-3 w-3" : "h-4 w-4"} />
          </span>
        ) : null}

        <span
          aria-hidden="true"
          className={cn(
            "kr-loader-group inline-flex items-center",
            isSmall ? "kr-loader-sm gap-1.5" : "gap-3.5",
          )}
        >
          <span className="kr-loader">
            <svg viewBox="0 0 80 80">
              <circle r="32" cy="40" cx="40" />
            </svg>
          </span>

          <span className="kr-loader kr-loader-triangle">
            <svg viewBox="0 0 86 80">
              <polygon points="43 8 79 72 7 72" />
            </svg>
          </span>

          <span className="kr-loader">
            <svg viewBox="0 0 80 80">
              <rect height="64" width="64" y="8" x="8" />
            </svg>
          </span>
        </span>
      </span>

      {!isSmall && showTrain ? (
        <span
          aria-hidden="true"
          className="block h-1.5 w-44 max-w-full rounded-full border border-border bg-background"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent, transparent 10px, rgba(195,74,49,0.5) 10px, rgba(195,74,49,0.5) 12px)",
          }}
        />
      ) : null}

      {label ? (
        <span className="font-mono text-xs font-medium tracking-wide text-muted-foreground">{label}</span>
      ) : null}
    </span>
  );
}

export const Loader2 = Component;
export default Component;
