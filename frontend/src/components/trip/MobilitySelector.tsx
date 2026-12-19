import { Accessibility, Briefcase, CheckCircle2, User } from "lucide-react";
import { MOBILITY_LEVELS } from "@/data/railwayReference";
import { cn } from "@/lib/utils";
import type { MobilityLevel } from "@/types/api";

export interface MobilitySelectorProps {
  value: MobilityLevel;
  onChange: (value: MobilityLevel) => void;
  disabled?: boolean;
}

const MOBILITY_ICONS: Record<MobilityLevel, typeof User> = {
  SOLO: User,
  HEAVY_LUGGAGE: Briefcase,
  ELDERLY_WHEELCHAIR: Accessibility,
};

export function MobilitySelector({ value, onChange, disabled = false }: MobilitySelectorProps) {
  return (
    <fieldset className="flex flex-col gap-2.5" disabled={disabled}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <legend className="text-xs font-semibold tracking-wide text-[var(--text)]">
          Passenger Mobility Profile
        </legend>
        <span className="text-xs text-[var(--text-muted)]">
          Reference multipliers adjust platform walk duration
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Passenger mobility level"
        className="grid gap-3 sm:grid-cols-3"
      >
        {MOBILITY_LEVELS.map((card) => {
          const selected = value === card.level;
          const Icon = MOBILITY_ICONS[card.level];
          return (
            <button
              key={card.level}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(card.level)}
              className={cn(
                "group relative flex cursor-pointer flex-col justify-between gap-2.5 rounded-[var(--kr-radius-card)] p-3.5 text-left transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                "disabled:cursor-not-allowed disabled:opacity-50",
                selected
                  ? "border-[1.5px] border-[var(--action)] bg-[var(--surface-mist)]"
                  : "border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--text-muted)] hover:bg-[var(--surface-subtle)]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-[8px] border transition-colors",
                    selected
                      ? "border-[var(--action)]/40 bg-[var(--surface)] text-[var(--action)]"
                      : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>

                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-telemetry",
                      selected
                        ? "border-[var(--action)]/40 bg-[var(--surface)] text-[var(--action)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]",
                    )}
                  >
                    {card.multiplier}
                  </span>
                  <CheckCircle2
                    className={cn(
                      "h-4 w-4 transition-opacity",
                      selected
                        ? "text-[var(--action)] opacity-100"
                        : "text-[var(--text-muted)] opacity-40",
                    )}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <div className="text-sm font-semibold text-[var(--text)]">{card.title}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {card.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
