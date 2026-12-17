import { Component as Loader2Shapes } from "@/components/ui/loader-2";
import { cn } from "@/lib/utils";

export interface RailLoaderProps {
  size?: "sm" | "md" | "lg";
  variant?: "inline" | "track";
  label?: string;
  className?: string;
}

export function RailLoader({
  size = "md",
  variant = "inline",
  label,
  className,
}: RailLoaderProps) {
  if (variant === "track") {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-[12px] border-2 border-foreground/60 bg-card p-6",
          className,
        )}
      >
        <Loader2Shapes size="lg" label={label ?? "Loading railway telemetry..."} showTrain />
      </div>
    );
  }

  return <Loader2Shapes size={size} label={label} showTrain className={className} />;
}
