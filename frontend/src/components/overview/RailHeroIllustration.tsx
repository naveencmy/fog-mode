import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";

export type HeroRelayStage = "track" | "transfer" | "fallback";

export interface RailHeroIllustrationProps {
  telemetryBadge?: string;
}

const COS = 0.866;
const SIN = 0.36;
const OX = 280;
const OY = 132;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS) * 10) / 10,
    Math.round((OY + (x + y) * SIN - z) * 10) / 10,
  ];
}

function pts(coords: Array<[number, number, number]>): string {
  return coords.map(([x, y, z]) => iso(x, y, z).join(",")).join(" ");
}

function IsoBox({
  x,
  y,
  z = 0,
  w,
  d,
  h,
  top,
  left,
  right,
  stroke,
  strokeWidth = 0.8,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  top: string;
  left: string;
  right: string;
  stroke: string;
  strokeWidth?: number;
}) {
  return (
    <g>
      <polygon
        points={pts([
          [x, y + d, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x, y + d, z],
        ])}
        fill={left}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <polygon
        points={pts([
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x + w, y, z],
        ])}
        fill={right}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <polygon
        points={pts([
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ])}
        fill={top}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </g>
  );
}

const STAGES: Array<{
  id: HeroRelayStage;
  label: string;
  x: number;
  readout: string;
}> = [
  { id: "track", label: "Track", x: -120, readout: "200 OK · Tracking" },
  { id: "transfer", label: "Transfer", x: 0, readout: "FOG_CHECK · Buffer" },
  { id: "fallback", label: "Fallback", x: 120, readout: "FALLBACK · Ready" },
];

export function RailHeroIllustration({
  telemetryBadge = "Live telemetry",
}: RailHeroIllustrationProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [stage, setStage] = useState<HeroRelayStage>("transfer");
  const [autoCycle, setAutoCycle] = useState(true);

  useEffect(() => {
    if (!autoCycle || reduceMotion) return;
    const order: HeroRelayStage[] = ["track", "transfer", "fallback"];
    const timer = window.setInterval(() => {
      setStage((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [autoCycle, reduceMotion]);

  const active = STAGES.find((s) => s.id === stage) ?? STAGES[1];
  const [targetDx, targetDy] = (() => {
    const [ax, ay] = iso(active.x, 0, 0);
    const [bx, by] = iso(0, 0, 0);
    return [ax - bx, ay - by];
  })();

  const accent = isOps ? "#7DDDD6" : "#00658C";
  const signal = isOps ? "#22d3ee" : "#14B8C4";
  const stroke = isOps ? "#1E5163" : "#0B3547";
  const bogieColor = isOps ? "#051318" : "#1E3A47";

  const plinthTop = isOps ? "#0B2934" : "#F5FAFC";
  const plinthLeft = isOps ? "#071C24" : "#D4E5EC";
  const plinthRight = isOps ? "#05141A" : "#C1D7E0";
  const plinthStroke = isOps ? "#1D4E5E" : "#B2CCD6";
  const ballastTop = isOps ? "#0D2B36" : "#CBDDE3";
  const ballastSide = isOps ? "#081C24" : "#AEC7D0";
  const sleeperColor = isOps ? "#1D4452" : "#8FA9B5";

  const bodyTop = isOps ? "#1D5E70" : "#FFFFFF";
  const bodyLeft = isOps ? "#124250" : "#DDF3F8";
  const bodyRight = isOps ? "#0B2C36" : "#BEDEE6";
  const activeColor = stage === "fallback" ? "#f59e0b" : signal;

  const handleSelect = (next: HeroRelayStage) => {
    setAutoCycle(false);
    setStage(next);
  };

  return (
    <div className="flex flex-col gap-3.5 rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--kr-shadow-card)] sm:p-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3 text-xs">
        <span className="font-[family-name:var(--kr-font-display)] text-sm font-bold text-[var(--text)]">
          Live Corridor Telemetry
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--action)]">
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
              style={{ backgroundColor: activeColor }}
            />
            <span
              className="relative inline-flex h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: activeColor }}
            />
          </span>
          {telemetryBadge}
        </span>
      </div>

      {/* Exact 2:1 Isometric Telemetry Plinth */}
      <div className="relative overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-mist)]/65 px-2 py-2">
        <svg
          viewBox="0 0 560 235"
          className="block h-auto w-full"
          role="img"
          aria-label="Live isometric railway corridor telemetry illustration"
        >
          <defs>
            <filter id="heroPulseGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.5" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Floating Beveled Isometric Plinth */}
          <IsoBox
            x={-200}
            y={-48}
            z={-14}
            w={400}
            d={96}
            h={14}
            top={plinthTop}
            left={plinthLeft}
            right={plinthRight}
            stroke={plinthStroke}
            strokeWidth={1}
          />

          {/* Subtle Grid */}
          {[-150, -90, -30, 30, 90, 150].map((gx) => {
            const [x1, y1] = iso(gx, -46, 0.2);
            const [x2, y2] = iso(gx, 46, 0.2);
            return <line key={gx} x1={x1} y1={y1} x2={x2} y2={y2} stroke={isOps ? "#123C4B" : "#DFEEF3"} strokeWidth="0.6" />;
          })}

          {/* Ballasted Track Bed + Sleepers + Twin Rails */}
          <IsoBox
            x={-188}
            y={-15}
            z={0}
            w={376}
            d={30}
            h={3}
            top={ballastTop}
            left={ballastSide}
            right={ballastSide}
            stroke={isOps ? "#163F4D" : "#B4CCD4"}
            strokeWidth={0.6}
          />
          {Array.from({ length: 19 }, (_, i) => -174 + i * 19).map((sx) => (
            <polygon
              key={sx}
              points={pts([
                [sx, -12, 3.3],
                [sx + 4.5, -12, 3.3],
                [sx + 4.5, 12, 3.3],
                [sx, 12, 3.3],
              ])}
              fill={sleeperColor}
            />
          ))}
          {[-6.5, 6.5].map((off) => {
            const [x1, y1] = iso(-188, off, 4.4);
            const [x2, y2] = iso(188, off, 4.4);
            return <line key={off} x1={x1} y1={y1} x2={x2} y2={y2} stroke={accent} strokeWidth="1.8" strokeLinecap="round" />;
          })}

          {/* Active Signal Rail Flow */}
          {(() => {
            const [sx1, sy1] = iso(-120, 0, 4.6);
            const [sx2, sy2] = iso(active.x, 0, 4.6);
            return (
              <motion.line
                x1={sx1}
                y1={sy1}
                initial={false}
                animate={{ x2: sx2, y2: sy2 }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 220, damping: 24 }}
                stroke={activeColor}
                strokeWidth="3.2"
                filter="url(#heroPulseGlow)"
              />
            );
          })()}

          {/* 3 Isometric Station Beacon Posts */}
          {STAGES.map((node) => {
            const [nx, ny] = iso(node.x, -26, 4);
            const [ntx, nty] = iso(node.x, -26, 24);
            const [rx, ry] = iso(node.x, 0, 4.6);
            const isSelected = node.id === stage;
            const nodeColor = node.id === "fallback" ? "#f59e0b" : signal;
            return (
              <g
                key={node.id}
                onClick={() => handleSelect(node.id)}
                role="button"
                tabIndex={0}
                aria-label={`Select ${node.label} stage`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelect(node.id);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                <line x1={nx} y1={ny} x2={ntx} y2={nty} stroke={isOps ? "#5EA5B8" : "#4E6B7A"} strokeWidth="2" />
                {isSelected && !reduceMotion ? (
                  <motion.circle
                    key={`${node.id}-ripple`}
                    cx={rx}
                    cy={ry}
                    r={6}
                    fill="none"
                    stroke={nodeColor}
                    strokeWidth="2"
                    initial={{ r: 5, opacity: 0.9 }}
                    animate={{ r: 22, opacity: 0 }}
                    transition={{ duration: 1.0, ease: "easeOut" }}
                  />
                ) : null}
                <circle
                  cx={ntx}
                  cy={nty}
                  r={isSelected ? 4.5 : 3.5}
                  fill={isSelected ? nodeColor : isOps ? "#092B39" : "#FFFFFF"}
                  stroke={isSelected ? "#FFFFFF" : nodeColor}
                  strokeWidth="1.4"
                />
              </g>
            );
          })}

          {/* Exact 2:1 Isometric Locomotive (centered at x=0, slides cleanly along rail vector) */}
          <motion.g
            initial={false}
            animate={{ x: targetDx, y: targetDy }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 210, damping: 24 }}
            className="pointer-events-none"
          >
            {/* Headlight Cone */}
            <motion.polygon
              points={`${iso(24, -4, 12).join(",")} ${iso(78, -22, 4).join(",")} ${iso(78, 22, 4).join(",")}`}
              fill={stage === "fallback" ? "#FDE68A" : isOps ? "#7DDDD6" : "#FDE68A"}
              animate={reduceMotion ? undefined : { opacity: [0.18, 0.4, 0.18] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
            />
            {/* Contact Shadow */}
            <polygon
              points={pts([
                [-24, -8, 4.1],
                [28, -8, 4.1],
                [28, 13, 4.1],
                [-24, 13, 4.1],
              ])}
              fill={isOps ? "rgba(0,0,0,0.45)" : "rgba(11,53,71,0.16)"}
            />
            {/* Bogie Wheels */}
            <IsoBox x={-19} y={-8} z={4} w={11} d={16} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            <IsoBox x={6} y={-8} z={4} w={11} d={16} h={3.5} top={bogieColor} left={bogieColor} right={bogieColor} stroke="none" />
            {/* Main Locomotive Body */}
            <IsoBox
              x={-24}
              y={-10}
              z={7.5}
              w={42}
              d={20}
              h={19}
              top={bodyTop}
              left={bodyLeft}
              right={bodyRight}
              stroke={stroke}
              strokeWidth={1}
            />
            {/* Sloped Aerodynamic Nose */}
            <polygon
              points={pts([
                [18, -10, 26.5],
                [29, -8, 13.5],
                [29, 8, 13.5],
                [18, 10, 26.5],
              ])}
              fill={bodyTop}
              stroke={stroke}
              strokeWidth={0.95}
              strokeLinejoin="round"
            />
            <polygon
              points={pts([
                [18, 10, 26.5],
                [29, 8, 13.5],
                [29, 8, 7.5],
                [18, 10, 7.5],
              ])}
              fill={bodyLeft}
              stroke={stroke}
              strokeWidth={0.95}
              strokeLinejoin="round"
            />
            {/* Angled Windshield */}
            <polygon
              points={pts([
                [19.5, -6.5, 24],
                [25, -5.5, 17.5],
                [25, 5.5, 17.5],
                [19.5, 6.5, 24],
              ])}
              fill={isOps ? "#0B2E3B" : "#102F46"}
            />
            {/* Side Windows */}
            {[-18, -8, 2].map((wx) => (
              <polygon
                key={wx}
                points={pts([
                  [wx, 10.15, 16.5],
                  [wx + 7, 10.15, 16.5],
                  [wx + 7, 10.15, 22],
                  [wx, 10.15, 22],
                ])}
                fill={activeColor}
                fillOpacity={0.78}
              />
            ))}
            {/* Accent Livery Stripe */}
            <polygon
              points={pts([
                [-24, 10.15, 11.5],
                [18, 10.15, 11.5],
                [18, 10.15, 13.8],
                [-24, 10.15, 13.8],
              ])}
              fill={activeColor}
            />
            {/* Diamond Pantograph */}
            {(() => {
              const p1 = iso(-4, 0, 26.5);
              const p2 = iso(4, 0, 34);
              const p3 = iso(-12, 0, 34);
              const p4 = iso(-4, 0, 39);
              return (
                <g stroke={isOps ? "#98BFC6" : "#0B3547"} strokeWidth="1.2" fill="none">
                  <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} />
                  <line x1={p1[0]} y1={p1[1]} x2={p3[0]} y2={p3[1]} />
                  <line x1={p2[0]} y1={p2[1]} x2={p4[0]} y2={p4[1]} />
                  <line x1={p3[0]} y1={p3[1]} x2={p4[0]} y2={p4[1]} />
                </g>
              );
            })()}
            {/* Leader Line + Floating Status Readout Chip */}
            {(() => {
              const [ax, ay] = iso(0, 0, 39);
              const [lx, ly] = iso(0, 0, 56);
              return (
                <g>
                  <line x1={ax} y1={ay} x2={lx} y2={ly + 9} stroke={activeColor} strokeWidth="1" strokeDasharray="2 2" opacity={0.8} />
                  <g transform={`translate(${lx}, ${ly})`}>
                    <rect
                      x={-62}
                      y={-10}
                      width={124}
                      height={19}
                      rx={9.5}
                      fill={isOps ? "#092B39" : "#FFFFFF"}
                      stroke={activeColor}
                      strokeWidth="1.2"
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill={isOps ? "#F0F8F8" : "#0B3547"}
                      fontSize="8.8"
                      fontWeight="700"
                      style={{ fontFamily: "var(--kr-font-mono)" }}
                    >
                      {active.readout}
                    </text>
                  </g>
                </g>
              );
            })()}
          </motion.g>
        </svg>
      </div>

      {/* Bottom 3 interactive pill buttons */}
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Corridor telemetry stages">
        {STAGES.map((btn) => {
          const isSelected = btn.id === stage;
          return (
            <button
              key={btn.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleSelect(btn.id)}
              className={cn(
                "cursor-pointer rounded-full border py-1.5 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                isSelected
                  ? btn.id === "fallback"
                    ? "border-[#f59e0b] bg-[#FEF3C7] text-[#92400E]"
                    : "border-[var(--accent)] bg-[var(--surface-mist)] text-[var(--action)] shadow-xs"
                  : "border-[var(--border)] bg-[var(--surface-mist)]/60 text-[var(--text-muted)] hover:bg-[var(--surface-mist)] hover:text-[var(--text)]",
              )}
            >
              {btn.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
