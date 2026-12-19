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
              "inline-flex items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-mist)] text-[var(--action)]",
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
          className="block h-1.5 w-44 max-w-full rounded-full border border-[var(--border)] bg-[var(--surface-subtle)]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent, transparent 10px, var(--accent) 10px, var(--accent) 12px)",
          }}
        />
      ) : null}

      {label ? (
        <span className="text-xs font-medium text-[var(--text-muted)]">{label}</span>
      ) : null}
    </span>
  );
}

export const Loader2 = Component;
export default Component;
