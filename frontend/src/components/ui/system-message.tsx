import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

const systemMessageVariants = cva(
  "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-sm transition-colors",
  {
    variants: {
      variant: {
        action: "border-sky-200/80 text-sky-950 bg-white",
        warning: "border-amber-200/90 text-amber-950 bg-white",
        error: "border-red-200/90 text-red-950 bg-white",
      },
      fill: {
        true: "",
        false: "bg-white",
      },
    },
    compoundVariants: [
      {
        variant: "action",
        fill: true,
        className: "bg-sky-50/90 border-sky-200 text-sky-950",
      },
      {
        variant: "warning",
        fill: true,
        className: "bg-amber-50/90 border-amber-200 text-amber-950",
      },
      {
        variant: "error",
        fill: true,
        className: "bg-red-50/90 border-red-200 text-red-950",
      },
    ],
    defaultVariants: {
      variant: "action",
      fill: false,
    },
  }
);

export interface SystemMessageCta {
  label: string;
  onClick?: () => void;
  variant?: "solid" | "outline";
}

export interface SystemMessageProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof systemMessageVariants> {
  icon?: React.ReactNode;
  isIconHidden?: boolean;
  cta?: SystemMessageCta;
}

export function SystemMessage({
  className,
  variant = "action",
  fill = false,
  icon,
  isIconHidden = false,
  cta,
  children,
  ...props
}: SystemMessageProps) {
  const defaultIcon =
    variant === "error" ? (
      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
    ) : variant === "warning" ? (
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
    ) : (
      <Info className="h-4 w-4 shrink-0 text-[#0E7490]" />
    );

  const ctaClasses =
    variant === "error"
      ? cta?.variant === "solid"
        ? "bg-red-600 text-white hover:bg-red-700"
        : "border border-red-300 bg-white text-red-800 hover:bg-red-50"
      : variant === "warning"
      ? cta?.variant === "solid"
        ? "bg-amber-600 text-white hover:bg-amber-700"
        : "border border-amber-300 bg-white text-amber-900 hover:bg-amber-50"
      : cta?.variant === "solid"
      ? "bg-[#0E7490] text-white hover:bg-[#0B5E75]"
      : "border border-sky-300 bg-white text-[#0E7490] hover:bg-sky-50";

  return (
    <div
      role="status"
      className={cn(systemMessageVariants({ variant, fill }), className)}
      {...props}
    >
      {!isIconHidden && (
        <div className="mt-0.5 shrink-0">{icon ?? defaultIcon}</div>
      )}
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {cta && (
        <button
          type="button"
          onClick={cta.onClick}
          className={cn(
            "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
            ctaClasses
          )}
        >
          {cta.label}
        </button>
      )}
    </div>
  );
}

export default SystemMessage;
