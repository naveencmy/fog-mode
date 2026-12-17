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
    "bg-accent text-accent-foreground font-semibold hover:bg-[#d1543a] active:bg-[#ad3e27] border border-[#e0573d]/60 shadow-[0_6px_20px_-6px_rgba(195,74,49,0.45)]",
  secondary:
    "bg-secondary text-secondary-foreground font-medium hover:bg-[#2d2619] border border-input",
  outline:
    "bg-transparent text-foreground font-medium hover:bg-secondary/80 border border-input",
  ghost:
    "bg-transparent text-muted-foreground font-medium hover:text-foreground hover:bg-secondary/70 border border-transparent",
  destructive:
    "bg-destructive text-destructive-foreground font-semibold hover:bg-[#ff7b80] border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-xs rounded-[8px]",
  md: "h-10 px-4 text-sm rounded-[8px]",
  lg: "h-11 px-5 text-sm rounded-[10px]",
  icon: "h-10 w-10 rounded-[8px] p-0",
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
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 select-none",
        "disabled:pointer-events-none disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
});
