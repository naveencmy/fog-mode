import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("kr-skeleton rounded-[10px] border border-[var(--border)]", className)}
      {...props}
    />
  );
}
