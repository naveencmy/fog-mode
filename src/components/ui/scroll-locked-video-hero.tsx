import { ArrowDown, ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

export interface MetroHeroProps {
  videoSrc?: string;
  title?: string;
  scrollHint?: string;
  tagline?: string;
  signature?: { name: string; url: string } | false;
  /** Total input distance (px) needed to scrub the full video. */
  scrubDistance?: number;
  /** Release page scroll lock once scrubbed to the end. */
  releaseOnEnd?: boolean;
  /** Render sized to fit inside a dashboard container instead of full 100dvh. */
  contained?: boolean;
  onConfigureJourney?: () => void;
  onSkipToContent?: () => void;
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_VIDEO =
  "https://cdn.21st.dev/assets/mirror/21/21a77eac28eacbb7e142016eefeaa0b4a766619e51113629a3bc6df6af066c0f.mp4";
const DEFAULT_SIGNATURE = {
  name: "guglielmogiannattasio.exe",
  url: "https://www.guglielmogiannattasio.it",
};

const COL_BG = "#16120b";
const COL_TEXT = "#f3ead3";

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export default function MetroHero({
  videoSrc = DEFAULT_VIDEO,
  title = "KERNELRAISE",
  scrollHint = "SCROLL TO SCRUB",
  tagline = "Every winter rail connection, predicted before fog hits.",
  signature = DEFAULT_SIGNATURE,
  scrubDistance = 2400,
  releaseOnEnd = true,
  contained = false,
  onConfigureJourney,
  onSkipToContent,
  className,
  style,
}: MetroHeroProps) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const taglineRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const [ready, setReady] = useState(false);
  const [released, setReleased] = useState(false);
  const releaseFnRef = useRef<(() => void) | null>(null);
  const resetFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    const section = sectionRef.current;
    if (!videoEl || !section) return;
    const video: HTMLVideoElement = videoEl;

    const reduceMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    let duration = 0;
    let rafId = 0;
    let targetProgress = reduceMotion ? 0.92 : 0;
    let currentProgress = reduceMotion ? 0.92 : 0;
    let hasStartedScrolling = reduceMotion;
    let isSeeking = false;
    let pendingTime: number | null = null;
    let locked = false;
    let lockedScrollY = 0;
    let touchStartY = 0;
    let manuallyReleased = reduceMotion;

    const onLoadedData = () => {
      duration = video.duration || 0;
      setReady(true);
      if (reduceMotion && duration > 0) {
        try {
          video.currentTime = duration * 0.92;
        } catch {
          // Ignore seek errors in non-media test environments.
        }
      }
    };
    video.addEventListener("loadeddata", onLoadedData);

    const kickstartLoad = () => {
      try {
        if (typeof video.play !== "function") return;
        const p = video.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (typeof video.pause === "function") video.pause();
          }).catch(() => {});
        } else if (typeof video.pause === "function") {
          video.pause();
        }
      } catch {
        // Ignore unimplemented media playback in jsdom/headless environments.
      }
    };
    kickstartLoad();

    const onSeeked = () => {
      isSeeking = false;
      if (pendingTime !== null) {
        const t = pendingTime;
        pendingTime = null;
        isSeeking = true;
        try {
          video.currentTime = t;
        } catch {
          isSeeking = false;
        }
      }
    };
    video.addEventListener("seeked", onSeeked);

    function seekTo(t: number) {
      if (isSeeking) {
        pendingTime = t;
        return;
      }
      isSeeking = true;
      try {
        video.currentTime = t;
      } catch {
        isSeeking = false;
      }
    }

    function engageLock() {
      if (locked || manuallyReleased || typeof document === "undefined") return;
      locked = true;
      setReleased(false);
      lockedScrollY = window.scrollY;
      const b = document.body.style;
      b.position = "fixed";
      b.top = `-${lockedScrollY}px`;
      b.left = "0";
      b.right = "0";
      b.width = "100%";
      b.height = "100%";
      b.overscrollBehavior = "none";
    }

    function releaseLock() {
      if (!locked || typeof document === "undefined") return;
      locked = false;
      manuallyReleased = true;
      setReleased(true);
      const y = lockedScrollY;
      const b = document.body.style;
      b.position = "";
      b.top = "";
      b.left = "";
      b.right = "";
      b.width = "";
      b.height = "";
      b.overscrollBehavior = "";
      window.scrollTo(0, y);
    }

    releaseFnRef.current = releaseLock;
    resetFnRef.current = () => {
      manuallyReleased = false;
      targetProgress = 0;
      hasStartedScrolling = false;
      window.scrollTo(0, 0);
      engageLock();
    };

    if (!reduceMotion) {
      engageLock();
    } else {
      setReleased(true);
    }

    function addDelta(deltaY: number): boolean {
      if (!locked) {
        // Re-lock when user returns to top and scrolls upward into the hero
        if (
          releaseOnEnd &&
          typeof window !== "undefined" &&
          window.scrollY <= 4 &&
          deltaY < 0 &&
          targetProgress >= 0.99
        ) {
          manuallyReleased = false;
          engageLock();
        } else {
          return false;
        }
      }

      if (releaseOnEnd && targetProgress >= 0.995 && deltaY > 0) {
        releaseLock();
        return false;
      }

      const next = clamp(targetProgress + deltaY / scrubDistance, 0, 1);
      targetProgress = next;
      if (targetProgress > 0.001) hasStartedScrolling = true;
      return true;
    }

    const onWheel = (e: WheelEvent) => {
      if (addDelta(e.deltaY)) {
        e.preventDefault();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? touchStartY;
      const deltaY = touchStartY - y;
      touchStartY = y;
      if (addDelta(deltaY)) {
        e.preventDefault();
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    section.addEventListener("touchstart", onTouchStart, { passive: true, capture: true });
    section.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });

    function frame() {
      currentProgress += (targetProgress - currentProgress) * 0.18;

      if (duration > 0) {
        seekTo(currentProgress * duration);
      }

      if (videoRef.current) {
        const scale = 1 + currentProgress * 0.06;
        videoRef.current.style.transform = `scale(${scale})`;
      }
      if (titleRef.current) {
        const t = 1 - clamp(currentProgress / 0.35, 0, 1);
        titleRef.current.style.opacity = String(t);
        titleRef.current.style.transform = `translateY(${(1 - t) * -24}px) scale(${0.96 + t * 0.04})`;
        titleRef.current.style.filter = `blur(${(1 - t) * 10}px)`;
      }
      if (hintRef.current) {
        hintRef.current.style.opacity = hasStartedScrolling ? "0" : "1";
      }
      if (taglineRef.current) {
        const t = clamp((currentProgress - 0.72) / 0.24, 0, 1);
        taglineRef.current.style.opacity = String(t);
        taglineRef.current.style.transform = `translateY(${(1 - t) * 20}px) scale(${0.97 + t * 0.03})`;
        taglineRef.current.style.filter = `blur(${(1 - t) * 8}px)`;
      }
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${currentProgress})`;
      }

      rafId = requestAnimationFrame(frame);
    }

    if (!reduceMotion) {
      rafId = requestAnimationFrame(frame);
    }

    return () => {
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("seeked", onSeeked);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      section.removeEventListener("touchstart", onTouchStart, true);
      section.removeEventListener("touchmove", onTouchMove, true);
      cancelAnimationFrame(rafId);
      releaseLock();
    };
  }, [scrubDistance, releaseOnEnd]);

  const handleSkipClick = () => {
    releaseFnRef.current?.();
    onSkipToContent?.();
  };

  const handleJourneyClick = () => {
    releaseFnRef.current?.();
    onConfigureJourney?.();
  };

  return (
    <div
      ref={sectionRef}
      className={cn(
        "relative w-full overflow-hidden",
        contained
          ? "h-[min(76vh,620px)] rounded-[14px] border-2 border-foreground/75 shadow-[0_24px_60px_-18px_rgba(0,0,0,0.88)]"
          : "h-dvh",
        className,
      )}
      style={{
        background: COL_BG,
        touchAction: released ? "auto" : "none",
        ...style,
      }}
    >
      <video
        ref={videoRef}
        src={videoSrc}
        muted
        playsInline
        preload="auto"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: ready ? 0.72 : 0,
          transformOrigin: "center center",
          willChange: "transform",
          transition: "opacity 0.6s ease",
          touchAction: "none",
          pointerEvents: "none",
        }}
      />

      {/* Warm espresso & terracotta atmospheric vignette matching station-board theme */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(22,18,11,0.55), rgba(22,18,11,0.18) 35%, rgba(22,18,11,0.35) 70%, rgba(22,18,11,0.88))",
          pointerEvents: "none",
        }}
      />

      {/* Top HUD bar inside hero */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <span className="rounded-full border border-foreground/30 bg-card/85 px-3 py-1 font-mono text-[11px] font-bold tracking-[0.18em] text-foreground uppercase backdrop-blur-xs">
          RAIL TRANSIT CINEMA · LIVE SCRUB
        </span>

        <div className="flex items-center gap-2">
          {released ? (
            <button
              type="button"
              onClick={() => resetFnRef.current?.()}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-input bg-card/90 px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-secondary"
            >
              <RotateCcw className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>Re-lock Scrub</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSkipClick}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-input bg-card/90 px-3 py-1.5 font-mono text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              <span>Skip to Telemetry</span>
              <ArrowDown className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            </button>
          )}

          {onConfigureJourney ? (
            <button
              type="button"
              onClick={handleJourneyClick}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-ring/60 bg-accent px-3 py-1.5 font-mono text-xs font-semibold text-accent-foreground transition-colors hover:bg-[#d1543a]"
            >
              <span>Configure Journey</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Main Title Overlay */}
      <div
        ref={titleRef}
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 6%",
          textAlign: "center",
          pointerEvents: "none",
        }}
      >
        <span
          className="font-[family-name:var(--kr-font-display)]"
          style={{
            fontWeight: 800,
            fontSize: "clamp(32px, 6.5vw, 84px)",
            lineHeight: 1,
            letterSpacing: "0.06em",
            color: COL_TEXT,
            textShadow: "0 6px 32px rgba(0,0,0,0.65)",
            display: "inline-block",
            willChange: "transform, filter, opacity",
          }}
        >
          {title}
        </span>
      </div>

      {/* Reveal Tagline Overlay */}
      {tagline ? (
        <div
          ref={taglineRef}
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 8%",
            textAlign: "center",
            opacity: 0,
            pointerEvents: "none",
          }}
        >
          <span
            className="font-[family-name:var(--kr-font-display)]"
            style={{
              fontWeight: 700,
              fontSize: "clamp(20px, 3.2vw, 38px)",
              lineHeight: 1.2,
              letterSpacing: "-0.01em",
              color: COL_TEXT,
              textShadow: "0 4px 24px rgba(0,0,0,0.65)",
            }}
          >
            {tagline}
          </span>
        </div>
      ) : null}

      {/* Scroll Hint */}
      <div
        ref={hintRef}
        style={{
          position: "absolute",
          left: "50%",
          bottom: "clamp(18px, 5vh, 40px)",
          transform: "translateX(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          color: "rgba(243,234,211,0.85)",
          fontFamily: "var(--kr-font-mono)",
          fontSize: "clamp(10px, 1.3vw, 12px)",
          fontWeight: 600,
          letterSpacing: "0.28em",
          transition: "opacity 0.4s ease",
          pointerEvents: "none",
        }}
      >
        <span>{scrollHint}</span>
        <svg width="14" height="18" viewBox="0 0 14 18" className="motion-safe:animate-bounce">
          <path
            d="M7 1 L7 17 M2 12 L7 17 L12 12"
            stroke="currentColor"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Bottom terracotta progress line */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 3,
          background: "rgba(243,234,211,0.16)",
        }}
      >
        <div
          ref={progressBarRef}
          style={{
            height: "100%",
            width: "100%",
            background: "linear-gradient(90deg, #c34a31, #e0573d, #f3ead3)",
            transform: "scaleX(0)",
            transformOrigin: "left center",
          }}
        />
      </div>

      {signature ? (
        <span
          style={{
            position: "absolute",
            right: "clamp(12px, 2.5vw, 24px)",
            bottom: "clamp(10px, 2vw, 18px)",
            fontFamily: "var(--kr-font-mono)",
            fontWeight: 500,
            fontSize: "clamp(10px, 1.2vw, 12px)",
            letterSpacing: "0.02em",
            color: "rgba(176,162,132,0.7)",
            zIndex: 2,
          }}
        >
          by{" "}
          <a
            href={signature.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: "rgba(176,162,132,0.75)",
              textDecoration: "none",
              transition: "color 0.2s ease",
            }}
            onMouseEnter={(e: MouseEvent<HTMLAnchorElement>) => {
              e.currentTarget.style.color = COL_TEXT;
            }}
            onMouseLeave={(e: MouseEvent<HTMLAnchorElement>) => {
              e.currentTarget.style.color = "rgba(176,162,132,0.75)";
            }}
          >
            {signature.name}
          </a>
        </span>
      ) : null}
    </div>
  );
}

export { MetroHero as ScrollLockedVideoHero };
