import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--action)] text-[var(--action-text)] font-semibold hover:bg-[var(--action-hover)] border border-transparent",
  secondary:
    "bg-[var(--surface)] text-[var(--text)] font-medium border border-[var(--border)] hover:bg-[var(--surface-mist)]",
  outline:
    "bg-[var(--surface)] text-[var(--text)] font-medium border border-[var(--border)] hover:bg-[var(--surface-mist)]",
  ghost:
    "bg-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text)] hover:bg-[var(--surface-mist)] border border-transparent",
  destructive:
    "bg-[var(--kr-critical)] text-[var(--kr-critical-text)] font-semibold hover:opacity-90 border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-xs rounded-[10px]",
  md: "h-10 px-4 text-sm rounded-[10px]",
  lg: "h-11 px-5 text-sm rounded-[10px]",
  icon: "h-10 w-10 rounded-[10px] p-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 select-none",
        "disabled:pointer-events-none disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
});
