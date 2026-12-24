import { useState } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  variant?: "lockup" | "icon";
  className?: string;
}

export function BrandLogo({ variant = "lockup", className }: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (variant === "icon") {
    if (imgFailed) {
      return <BrandMark className={cn("h-10 w-10 shrink-0 md:h-11 md:w-11", className)} />;
    }
    return (
      <img
        src="/brand/fogline-icon.png"
        alt="FogLine"
        onError={() => setImgFailed(true)}
        className={cn(
          "h-10 w-10 shrink-0 object-contain mix-blend-multiply md:h-11 md:w-11",
          className,
        )}
      />
    );
  }

  if (imgFailed) {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap leading-none",
          className,
        )}
      >
        <BrandMark className="h-10 w-10 shrink-0 md:h-11 md:w-11" />
        <span className="font-[family-name:var(--kr-font-display)] text-[22px] leading-none font-extrabold tracking-[-0.03em] md:text-[24px]">
          <span className="text-[#0F172A]">Fog</span>
          <span className="text-[#00B4D8]">Line</span>
        </span>
      </span>
    );
  }

  return (
    <img
      src="/brand/fogline-lockup.png"
      alt="FogLine"
      onError={() => setImgFailed(true)}
      className={cn(
        "block h-11 w-auto shrink-0 object-contain object-left mix-blend-multiply md:h-12",
        className,
      )}
    />
  );
}

export default BrandLogo;
