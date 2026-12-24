import { BrandLogo } from "@/components/BrandLogo";
import { cn } from "@/lib/utils";

export interface BrandSplashLoaderProps {
  label?: string;
  className?: string;
}

export function BrandSplashLoader({
  label = "Loading FogLine…",
  className,
}: BrandSplashLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex min-h-[220px] w-full flex-col items-center justify-center gap-3 rounded-2xl bg-[var(--brand-glacier)]/70 p-6 text-center",
        className,
      )}
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-200/80 motion-safe:animate-pulse">
        <BrandLogo variant="icon" className="h-12 w-12" />
      </div>
      <p className="text-xs font-semibold tracking-wide text-[#0F172A]/75">{label}</p>
    </div>
  );
}

export default BrandSplashLoader;

