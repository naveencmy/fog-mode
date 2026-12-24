import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "framer-motion";
import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface ConnectionQaDeckProps {
  tone: "safe" | "at_risk" | "critical";
  badgeLabel: string;
  updatedLabel: string;
  verdict: string;
  headline: string;
  why: string;
  action: string;
  ctaLabel: string;
  onCtaClick: () => void;
}

export function ConnectionQaDeck({
  tone,
  badgeLabel,
  updatedLabel,
  verdict,
  headline,
  why,
  action,
  ctaLabel,
  onCtaClick,
}: ConnectionQaDeckProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const reduceMotion = useReducedMotion() ?? false;

  const StatusIcon =
    tone === "critical"
      ? OctagonAlert
      : tone === "at_risk"
        ? AlertTriangle
        : CheckCircle2;

  const dotColor =
    tone === "critical"
      ? "bg-[#E63946]"
      : tone === "at_risk"
        ? "bg-amber-500"
        : "bg-[#00B4D8]";

  const cards = [
    {
      id: "verdict",
      question: "Will I make my connection?",
      body: (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dotColor)} aria-hidden="true" />
            <span className="text-lg font-bold tracking-tight text-slate-900">{verdict}</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">{headline}</p>
        </div>
      ),
    },
    {
      id: "why",
      question: "Why?",
      body: (
        <p className="text-sm leading-relaxed font-medium text-slate-800">{why}</p>
      ),
    },
    {
      id: "action",
      question: "What should I do now?",
      body: (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed font-medium text-slate-700 sm:text-sm">{action}</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCtaClick();
            }}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-[#0096C7] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#007CA6]"
          >
            {ctaLabel}
          </button>
        </div>
      ),
    },
  ];

  const nextCard = () => setActiveIndex((prev) => (prev + 1) % cards.length);
  const prevCard = () => setActiveIndex((prev) => (prev - 1 + cards.length) % cards.length);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -45 || info.velocity.x < -280) {
      nextCard();
    } else if (info.offset.x > 45 || info.velocity.x > 280) {
      prevCard();
    }
  };

  return (
    <div id="conclusion-card" className="w-full select-none">
      {/* Top Anchor Pill */}
      <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
        <Badge tone={tone}>
          <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{badgeLabel}</span>
        </Badge>
        <span className="text-[11px] font-medium text-slate-500">{updatedLabel}</span>
      </div>

      {/* Tilted Stacked Card Deck */}
      <div className="relative mx-auto h-[176px] w-full">
        {cards.map((card, idx) => {
          const offset = (idx - activeIndex + cards.length) % cards.length;
          const isFront = offset === 0;
          const rotateDeg = offset === 0 ? 0 : offset === 1 ? 2.2 : -1.8;
          const translateY = offset * 7;
          const scale = 1 - offset * 0.04;
          const opacity = offset === 0 ? 1 : offset === 1 ? 0.86 : 0.65;
          const zIndex = 30 - offset * 10;

          if (!isFront) {
            return (
              <div
                key={card.id}
                aria-hidden="true"
                style={{
                  zIndex,
                  transform: `translateY(${translateY}px) scale(${scale}) rotate(${rotateDeg}deg)`,
                  opacity,
                }}
                className="pointer-events-none absolute inset-x-0 top-0 h-[158px] rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-transform duration-200"
              />
            );
          }

          return (
            <AnimatePresence mode="popLayout" key={card.id}>
              <motion.div
                key={`${card.id}-${activeIndex}`}
                style={{ zIndex }}
                initial={reduceMotion ? false : { opacity: 0, x: 24, rotate: 2 }}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, x: -24, rotate: -2 }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 360, damping: 30 }
                }
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.22}
                onDragEnd={handleDragEnd}
                onClick={nextCard}
                role="button"
                tabIndex={0}
                aria-label={`${card.question} (Card ${activeIndex + 1} of ${cards.length}, tap or swipe for next)`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    nextCard();
                  } else if (e.key === "ArrowRight") {
                    nextCard();
                  } else if (e.key === "ArrowLeft") {
                    prevCard();
                  }
                }}
                className="absolute inset-x-0 top-0 flex h-[158px] cursor-grab flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-md active:cursor-grabbing"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                    {card.question}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Swipe or tap
                  </span>
                </div>
                <div className="my-auto">{card.body}</div>
              </motion.div>
            </AnimatePresence>
          );
        })}
      </div>

      {/* Centered 1 / 3 Pill Counter + Indicator Dots */}
      <div className="mt-1.5 flex items-center justify-center gap-2.5">
        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 shadow-xs border border-slate-200">
          {activeIndex + 1} / {cards.length}
        </span>
        <div className="flex items-center gap-1.5">
          {cards.map((card, idx) => (
            <button
              key={card.id}
              type="button"
              aria-label={`Show card ${idx + 1}: ${card.question}`}
              onClick={() => setActiveIndex(idx)}
              className={cn(
                "h-1.5 cursor-pointer rounded-full transition-all",
                idx === activeIndex ? "w-5 bg-[#0E7490]" : "w-1.5 bg-slate-300",
              )}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default ConnectionQaDeck;

