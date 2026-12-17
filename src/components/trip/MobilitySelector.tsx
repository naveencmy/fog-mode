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
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <legend className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
          Passenger Mobility Profile
        </legend>
        <span className="text-[11px] text-muted-foreground">
          Reference multipliers shown; backend computes final transfer time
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
                "group relative flex flex-col justify-between gap-3 rounded-[12px] border p-4 text-left transition-[color,background-color,border-color,box-shadow] duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                "disabled:cursor-not-allowed disabled:opacity-50",
                selected
                  ? "border-2 border-accent bg-secondary shadow-[0_0_0_1px_rgba(195,74,49,0.35),0_12px_28px_-10px_rgba(195,74,49,0.25)]"
                  : "border-border bg-background/60 hover:border-input hover:bg-secondary",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex h-9 w-9 items-center justify-center rounded-[8px] border transition-colors",
                    selected
                      ? "border-accent/55 bg-accent/18 text-accent"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>

                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-xs font-semibold text-foreground tabular-telemetry">
                    {card.multiplier}
                  </span>
                  <CheckCircle2
                    className={cn(
                      "h-4 w-4 transition-opacity",
                      selected ? "text-accent opacity-100" : "text-muted-foreground opacity-25",
                    )}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <div className="text-sm font-semibold text-foreground">{card.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{card.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
