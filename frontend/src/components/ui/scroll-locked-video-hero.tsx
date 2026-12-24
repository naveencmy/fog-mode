import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface MetroHeroProps {
  videoSrc?: string;
  title?: string;
  scrollHint?: string;
  tagline?: string;
  /** Total input distance (px) needed to scrub the full video. */
  scrubDistance?: number;
  /** Release page scroll lock once scrubbed to the end. */
  releaseOnEnd?: boolean;
  /** Render sized to fit inside a dashboard container instead of full 100dvh. */
  contained?: boolean;
  onEnterDashboard?: () => void;
  onConfigureJourney?: () => void;
  onSkipToContent?: () => void;
  onScrollComplete?: () => void;
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_VIDEO =
  "https://cdn.21st.dev/assets/mirror/21/21a77eac28eacbb7e142016eefeaa0b4a766619e51113629a3bc6df6af066c0f.mp4";

const COL_BG = "#060C0D";
const COL_TEXT = "#E8F6F7";

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export default function MetroHero({
  videoSrc = DEFAULT_VIDEO,
  title = "FOGLINE",
  scrollHint = "SCROLL TO SCRUB",
  tagline = "Every winter rail connection, predicted before fog hits.",
  scrubDistance = 2400,
  releaseOnEnd = true,
  contained = false,
  onEnterDashboard,
  onConfigureJourney,
  onSkipToContent,
  onScrollComplete,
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
  const [, setReleased] = useState(false);
  const releaseFnRef = useRef<(() => void) | null>(null);
  const resetFnRef = useRef<(() => void) | null>(null);
  const onScrollCompleteRef = useRef(onScrollComplete);
  onScrollCompleteRef.current = onScrollComplete;
  const completedRef = useRef(false);

  useEffect(() => {
    const videoEl = videoRef.current;
    const section = sectionRef.current;
    if (!videoEl || !section) return;
    const video: HTMLVideoElement = videoEl;

    const reduceMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    const effectiveScrubDistance =
      typeof window !== "undefined" && window.innerWidth < 768
        ? Math.min(scrubDistance, 600)
        : scrubDistance;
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
          }).catch(() => { });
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
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        // Never lock document.body on mobile touch viewports
        setReleased(true);
        return;
      }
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
      const isMobileTouch = typeof window !== "undefined" && window.innerWidth < 768;
      if (isMobileTouch) {
        const next = clamp(targetProgress + deltaY / 280, 0, 1);
        targetProgress = next;
        if (targetProgress > 0.001) hasStartedScrolling = true;
        if (releaseOnEnd && targetProgress >= 0.85 && deltaY > 0) {
          releaseLock();
          if (!completedRef.current) {
            completedRef.current = true;
            onScrollCompleteRef.current?.();
          }
        }
        return false; // never preventDefault native touch scroll on mobile
      }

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
        if (!completedRef.current) {
          completedRef.current = true;
          onScrollCompleteRef.current?.();
        }
        return false;
      }

      const next = clamp(targetProgress + deltaY / effectiveScrubDistance, 0, 1);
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

  return (
    <div
      ref={sectionRef}
      className={cn(
        "relative w-full overflow-x-hidden overflow-y-auto overscroll-y-contain",
        contained
          ? "min-h-[min(76vh,620px)] rounded-[14px] border border-[#1F5160] shadow-[0_24px_60px_-18px_rgba(0,0,0,0.88)]"
          : "min-h-[100dvh] pb-[calc(env(safe-area-inset-bottom,0px)+24px)]",
        className,
      )}
      style={{
        background: COL_BG,
        touchAction: "pan-y",
        WebkitOverflowScrolling: "touch",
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
          touchAction: "pan-y",
          pointerEvents: "none",
        }}
      />

      {/* Deep oceanic slate vignette matching Aqua Splash rail-dispatch theme */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(6,12,13,0.58), rgba(6,12,13,0.20) 35%, rgba(6,12,13,0.38) 70%, rgba(6,12,13,0.90))",
          pointerEvents: "none",
        }}
      />

      {/* Above-the-fold Skip / Get Started controls (absolute so center title stays dead-center) */}
      {(onEnterDashboard || onSkipToContent || onConfigureJourney) && (
        <div className="absolute top-4 right-4 z-20 flex items-center gap-2 sm:top-5 sm:right-6">
          {(onEnterDashboard || onSkipToContent) && (
            <button
              type="button"
              onClick={() => {
                releaseFnRef.current?.();
                if (onEnterDashboard) onEnterDashboard();
                else onSkipToContent?.();
              }}
              className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full border border-[#1F5160] bg-[#0D3443]/90 px-4 text-xs font-semibold text-[#E8F6F7] backdrop-blur-xs transition-colors hover:bg-[#123D4A]"
            >
              Skip
            </button>
          )}
          {onConfigureJourney && (
            <button
              type="button"
              onClick={() => {
                releaseFnRef.current?.();
                onConfigureJourney();
              }}
              className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full bg-[#00B4D8] px-4 text-xs font-bold text-[#092B39] transition-colors hover:bg-[#38CAE6]"
            >
              Get Started →
            </button>
          )}
        </div>
      )}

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
            letterSpacing: "-0.02em",
            color: COL_TEXT,
            textShadow: "0 6px 32px rgba(0,0,0,0.65)",
            display: "inline-block",
            willChange: "transform, filter, opacity",
          }}
        >
          {title === "FogLine" ? (
            <>
              <span className="text-[#F4FAFC]">Fog</span>
              <span className="text-[#00B4D8]">Line</span>
            </>
          ) : (
            title
          )}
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

      {/* Scroll Hint (clickable fallback on mobile) */}
      <button
        type="button"
        ref={hintRef as unknown as React.RefObject<HTMLButtonElement>}
        onClick={() => {
          releaseFnRef.current?.();
          onEnterDashboard?.();
        }}
        style={{
          position: "absolute",
          left: "50%",
          bottom: "calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 5vh, 40px))",
          transform: "translateX(-50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          color: "rgba(232, 246, 247, 0.88)",
          fontFamily: "var(--kr-font-mono)",
          fontSize: "clamp(10px, 1.3vw, 12px)",
          fontWeight: 600,
          letterSpacing: "clamp(0.14em, 0.5vw, 0.28em)",
          whiteSpace: "nowrap",
          width: "max-content",
          maxWidth: "calc(100vw - 24px)",
          textAlign: "center",
          transition: "opacity 0.4s ease",
          background: "transparent",
          border: "none",
          cursor: "pointer",
        }}
      >
        <span className="whitespace-nowrap">{scrollHint}</span>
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
      </button>

      {/* Bottom Aqua Splash progress line */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 3,
          background: "rgba(232, 246, 247, 0.16)",
        }}
      >
        <div
          ref={progressBarRef}
          style={{
            height: "100%",
            width: "100%",
            background: "linear-gradient(90deg, #4D7072, #85CED1, #E8F6F7)",
            transform: "scaleX(0)",
            transformOrigin: "left center",
          }}
        />
      </div>
    </div>
  );
}

export { MetroHero as ScrollLockedVideoHero };
