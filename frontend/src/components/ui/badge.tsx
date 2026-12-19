import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "accent" | "safe" | "at_risk" | "critical";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--surface-mist)] text-[var(--text)] border-[var(--border)]",
  accent: "bg-[var(--surface-mist)] text-[var(--action)] border-[var(--accent)]/45",
  safe: "bg-[var(--kr-safe-bg)] text-[var(--kr-safe)] border-[var(--kr-safe-border)]",
  at_risk: "bg-[var(--kr-at-risk-bg)] text-[var(--kr-at-risk)] border-[var(--kr-at-risk-border)]",
  critical: "bg-[var(--kr-critical-bg)] text-[var(--kr-critical)] border-[var(--kr-critical-border)]",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
