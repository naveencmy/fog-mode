import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "accent" | "safe" | "at_risk" | "critical";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-secondary text-muted-foreground border-border",
  accent: "bg-accent/18 text-[#ffb8a6] border-accent/45",
  safe: "bg-[#16A34A]/18 text-[#86efac] border-[#16A34A]/45",
  at_risk: "bg-[#D97706]/18 text-[#fcd34d] border-[#D97706]/45",
  critical: "bg-destructive/18 text-[#fca5a5] border-destructive/50",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider uppercase",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
