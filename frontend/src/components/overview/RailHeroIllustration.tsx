import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useAppMode } from "@/context/AppModeContext";
import { cn } from "@/lib/utils";

export type HeroRelayStage = "track" | "transfer" | "fallback";

export interface RailHeroIllustrationProps {
  telemetryBadge?: string;
  train1?: string;
  train2?: string;
  station?: string;
  fallbackTrainNo?: string | null;
}

const COS = 0.866;
const SIN = 0.34;
const OX = 280;
const OY = 128;

function iso(x: number, y: number, z = 0): [number, number] {
  return [
    Math.round((OX + (x - y) * COS) * 10) / 10,
    Math.round((OY + (x + y) * SIN - z) * 10) / 10,
  ];
}

function pts(coords: Array<[number, number, number]>): string {
  return coords.map(([x, y, z]) => iso(x, y, z).join(",")).join(" ");
}

function ShadedIsoBox({
  x,
  y,
  z = 0,
  w,
  d,
  h,
  top,
  left,
  right,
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
      />
      <polygon
        points={pts([
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x + w, y, z],
        ])}
        fill={right}
      />
      <polygon
        points={pts([
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ])}
        fill={top}
      />
    </g>
  );
}

/** Compact shaded isometric locomotive + 1 coupled coach (zero thick cartoon outlines) */
function IsometricMiniConsist({
  stripe,
  roofColor,
  sideColor,
  frontColor,
  headlightOn,
  headlightColor = "#FEF08A",
}: {
  stripe: string;
  roofColor: string;
  sideColor: string;
  frontColor: string;
  headlightOn: boolean;
  headlightColor?: string;
}) {
  return (
    <g>
      {/* Soft ground shadow */}
      <polygon
        points={pts([
          [-38, -8, 3.2],
          [26, -8, 3.2],
          [26, 8, 3.2],
          [-38, 8, 3.2],
        ])}
        fill="#0F172A"
        opacity={0.14}
      />

      {/* Glowing headlight cone cutting through mist */}
      {headlightOn && (
        <polygon
          points={pts([
            [24, -2, 8],
            [74, -13, 4],
            [74, 13, 4],
            [24, 2, 8],
          ])}
          fill={headlightColor}
          opacity={0.28}
        />
      )}

      {/* Coupled Coach (-38 to -6) */}
      <ShadedIsoBox
        x={-38}
        y={-6.5}
        z={4}
        w={31}
        d={13}
        h={12}
        top={roofColor}
        left={sideColor}
        right={frontColor}
      />
      {/* Coach dark window band & livery stripe */}
      <polygon
        points={pts([
          [-36, 6.6, 13.5],
          [-9, 6.6, 13.5],
          [-9, 6.6, 10.5],
          [-36, 6.6, 10.5],
        ])}
        fill="#0F172A"
        opacity={0.85}
      />
      <polygon
        points={pts([
          [-38, 6.6, 9.2],
          [-7, 6.6, 9.2],
          [-7, 6.6, 7.2],
          [-38, 6.6, 7.2],
        ])}
        fill={stripe}
      />
      {/* Coach rooftop AC pod */}
      <ShadedIsoBox
        x={-28}
        y={-3.5}
        z={16}
        w={11}
        d={7}
        h={2}
        top="#CBD5E1"
        left="#94A3B8"
        right="#64748B"
      />

      {/* Rubber gangway */}
      <ShadedIsoBox
        x={-7}
        y={-4.5}
        z={5}
        w={3}
        d={9}
        h={10}
        top="#1E293B"
        left="#0F172A"
        right="#0F172A"
      />

      {/* Sloped Nose Locomotive (-4 to +24) */}
      <ShadedIsoBox
        x={-4}
        y={-6.5}
        z={4}
        w={24}
        d={13}
        h={12.5}
        top={roofColor}
        left={sideColor}
        right={frontColor}
      />
      {/* Aerodynamic sloped cab nose (+20 to +25) */}
      <polygon
        points={pts([
          [20, -6.5, 16.5],
          [25, -6.5, 9.5],
          [25, 6.5, 9.5],
          [20, 6.5, 16.5],
        ])}
        fill={roofColor}
      />
      <polygon
        points={pts([
          [20, 6.5, 16.5],
          [25, 6.5, 9.5],
          [25, 6.5, 4],
          [20, 6.5, 4],
        ])}
        fill={sideColor}
      />
      <polygon
        points={pts([
          [25, -6.5, 9.5],
          [25, 6.5, 9.5],
          [25, 6.5, 4],
          [25, -6.5, 4],
        ])}
        fill={frontColor}
      />
      {/* Recessed dark cab windshield */}
      <polygon
        points={pts([
          [21, -4.5, 15.2],
          [24.2, -4.5, 10.6],
          [24.2, 4.5, 10.6],
          [21, 4.5, 15.2],
        ])}
        fill="#0F172A"
      />
      {/* Loco livery stripe */}
      <polygon
        points={pts([
          [-4, 6.6, 9.4],
          [24.5, 6.6, 9.4],
          [24.5, 6.6, 7.2],
          [-4, 6.6, 7.2],
        ])}
        fill={stripe}
      />
      {/* Loco rooftop AC pod */}
      <ShadedIsoBox
        x={4}
        y={-3.5}
        z={16.5}
        w={9}
        d={7}
        h={2}
        top="#CBD5E1"
        left="#94A3B8"
        right="#64748B"
      />
    </g>
  );
}

const STAGES: Array<{
  id: HeroRelayStage;
  label: string;
  readout: string;
}> = [
  { id: "track", label: "Track", readout: "200 OK · Tracking" },
  { id: "transfer", label: "Transfer", readout: "Transfer · Synced" },
  { id: "fallback", label: "Fallback", readout: "Fallback · Active" },
];

export function RailHeroIllustration({
  telemetryBadge = "Live telemetry",
  train1,
  train2,
  station,
  fallbackTrainNo,
}: RailHeroIllustrationProps) {
  const { isOps } = useAppMode();
  const reduceMotion = useReducedMotion() ?? false;
  const [stage, setStage] = useState<HeroRelayStage>("track");
  const [autoCycle, setAutoCycle] = useState(true);

  useEffect(() => {
    if (!autoCycle || reduceMotion) return;
    const order: HeroRelayStage[] = ["track", "transfer", "fallback"];
    const timer = window.setInterval(() => {
      setStage((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [autoCycle, reduceMotion]);

  const active = STAGES.find((s) => s.id === stage) ?? STAGES[0];
  const dynamicReadout =
    stage === "track"
      ? train1
        ? `200 OK · ${train1}`
        : active.readout
      : stage === "transfer"
        ? train1 && train2
          ? `${train1} → ${station || "HUB"} → ${train2}`
          : active.readout
        : fallbackTrainNo
          ? `Fallback · ${fallbackTrainNo}`
          : active.readout;
  const activeColor =
    stage === "fallback" ? "#F59E0B" : stage === "transfer" ? "#0284C7" : "#10B981";

  const handleSelect = (next: HeroRelayStage) => {
    setAutoCycle(false);
    setStage(next);
  };

  // Lane Y offsets
  const L1_Y = -34;
  const PF12_Y = -18;
  const L2_Y = 0;
  const PF3_Y = 18;
  const L3_Y = 34;

  // Train X offsets synced to active tab: full corridor glide; T2 clears before Fallback moves
  const t1X = stage === "track" ? 72 : stage === "transfer" ? -18 : -58;
  const t2X = stage === "track" ? -42 : stage === "transfer" ? 68 : 138;
  const t3X = stage === "fallback" ? 84 : -48;

  const [t1Dx, t1Dy] = (() => {
    const [ax, ay] = iso(t1X, L1_Y, 0);
    const [bx, by] = iso(0, L1_Y, 0);
    return [ax - bx, ay - by];
  })();

  const [t2Dx, t2Dy] = (() => {
    const [ax, ay] = iso(t2X, L2_Y, 0);
    const [bx, by] = iso(0, L2_Y, 0);
    return [ax - bx, ay - by];
  })();

  const [t3Dx, t3Dy] = (() => {
    const [ax, ay] = iso(t3X, L3_Y, 0);
    const [bx, by] = iso(0, L3_Y, 0);
    return [ax - bx, ay - by];
  })();

  const pillAnchor =
    stage === "track"
      ? iso(t1X + 4, L1_Y, 36)
      : stage === "transfer"
        ? iso(t2X - 10, PF12_Y, 44)
        : iso(t3X + 4, L3_Y, 36);

  const pf1Pos = iso(-155, PF12_Y - 2, 12);
  const pf2Pos = iso(-95, PF12_Y + 4, 12);
  const pf3Pos = iso(-135, PF3_Y, 12);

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

      {/* 3-Lane Isometric Rail Corridor (Full-bleed edge-to-edge) */}
      <div
        className={cn(
          "relative overflow-hidden rounded-[12px] border border-[var(--border)]",
          isOps ? "bg-[#092B39]" : "bg-[#E8F4FA]",
        )}
      >
        <svg
          viewBox="0 0 560 245"
          preserveAspectRatio="xMidYMid slice"
          className="block h-[235px] w-full"
          role="img"
          aria-label="3-lane isometric railway corridor telemetry"
        >
          {/* Full-bleed ground plane filling entire widget window */}
          <rect
            x="0"
            y="0"
            width="560"
            height="245"
            fill={isOps ? "#0B2934" : "#E8F4FA"}
          />
          {/* Drifting Translucent Mist / Fog Wisps */}
          {!reduceMotion && (
            <g opacity={isOps ? 0.12 : 0.45}>
              <motion.ellipse
                cx={190}
                cy={70}
                rx={75}
                ry={12}
                fill={isOps ? "#7DDDD6" : "#FFFFFF"}
                animate={{ cx: [170, 225, 170] }}
                transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
              />
              <motion.ellipse
                cx={370}
                cy={175}
                rx={85}
                ry={14}
                fill={isOps ? "#7DDDD6" : "#FFFFFF"}
                animate={{ cx: [390, 335, 390] }}
                transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }}
              />
            </g>
          )}

          {/* Full-bleed 3-Track Corridor Ground Apron (-380..+380) */}
          <ShadedIsoBox
            x={-380}
            y={-90}
            z={-8}
            w={760}
            d={180}
            h={8}
            top={isOps ? "#0B2934" : "#E8F4FA"}
            left={isOps ? "#071C24" : "#D4E8F2"}
            right={isOps ? "#05141A" : "#C6DEE9"}
          />

          {/* ==================== LANE 1: TRACK (PRIMARY TEAL #0E7490) ==================== */}
          <g opacity={stage === "fallback" ? 0.55 : 1}>
            <ShadedIsoBox
              x={-380}
              y={L1_Y - 10}
              z={0}
              w={760}
              d={20}
              h={2.4}
              top={isOps ? "#0F313E" : "#C5D5DD"}
              left={isOps ? "#09212A" : "#A7BAC4"}
              right={isOps ? "#071820" : "#96ABB6"}
            />
            {Array.from({ length: 34 }, (_, i) => -350 + i * 21).map((sx) => (
              <polygon
                key={`s1-${sx}`}
                points={pts([
                  [sx, L1_Y - 8, 2.6],
                  [sx + 4, L1_Y - 8, 2.6],
                  [sx + 4, L1_Y + 8, 2.6],
                  [sx, L1_Y + 8, 2.6],
                ])}
                fill={isOps ? "#1D4452" : "#8FA4B0"}
              />
            ))}
            {[-4.5, 4.5].map((off) => {
              const [x1, y1] = iso(-380, L1_Y + off, 3.2);
              const [x2, y2] = iso(380, L1_Y + off, 3.2);
              return (
                <line
                  key={`r1-${off}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stage === "track" ? "#0E7490" : "#64748B"}
                  strokeWidth="1.6"
                />
              );
            })}
          </g>

          {/* ==================== ISLAND PLATFORM (PF 1 & PF 2) ==================== */}
          <ShadedIsoBox
            x={-380}
            y={PF12_Y - 6}
            z={0}
            w={760}
            d={12}
            h={5}
            top={isOps ? "#163B48" : "#CBD5E1"}
            left={isOps ? "#0E2933" : "#94A3B8"}
            right={isOps ? "#091D25" : "#7B8FA3"}
          />
          {[-5.2, 4.2].map((off) => (
            <polygon
              key={`tac12-${off}`}
              points={pts([
                [-380, PF12_Y + off, 5.2],
                [380, PF12_Y + off, 5.2],
                [380, PF12_Y + off + 1, 5.2],
                [-380, PF12_Y + off + 1, 5.2],
              ])}
              fill="#F5B700"
            />
          ))}

          {/* ==================== LANE 2: TRANSFER (CONNECTING SKY-BLUE #0284C7) ==================== */}
          <g opacity={stage === "fallback" ? 0.55 : stage === "track" ? 0.65 : 1}>
            <ShadedIsoBox
              x={-380}
              y={L2_Y - 10}
              z={0}
              w={760}
              d={20}
              h={2.4}
              top={isOps ? "#0F313E" : "#C5D5DD"}
              left={isOps ? "#09212A" : "#A7BAC4"}
              right={isOps ? "#071820" : "#96ABB6"}
            />
            {Array.from({ length: 34 }, (_, i) => -350 + i * 21).map((sx) => (
              <polygon
                key={`s2-${sx}`}
                points={pts([
                  [sx, L2_Y - 8, 2.6],
                  [sx + 4, L2_Y - 8, 2.6],
                  [sx + 4, L2_Y + 8, 2.6],
                  [sx, L2_Y + 8, 2.6],
                ])}
                fill={isOps ? "#1D4452" : "#8FA4B0"}
              />
            ))}
            {[-4.5, 4.5].map((off) => {
              const [x1, y1] = iso(-380, L2_Y + off, 3.2);
              const [x2, y2] = iso(380, L2_Y + off, 3.2);
              return (
                <line
                  key={`r2-${off}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stage === "transfer" ? "#0284C7" : "#64748B"}
                  strokeWidth="1.6"
                />
              );
            })}
          </g>

          {/* ==================== PLATFORM 3 (STANDBY) ==================== */}
          <ShadedIsoBox
            x={-380}
            y={PF3_Y - 5.5}
            z={0}
            w={760}
            d={11}
            h={5}
            top={isOps ? "#163B48" : "#CBD5E1"}
            left={isOps ? "#0E2933" : "#94A3B8"}
            right={isOps ? "#091D25" : "#7B8FA3"}
          />
          <polygon
            points={pts([
              [-380, PF3_Y + 4, 5.2],
              [380, PF3_Y + 4, 5.2],
              [380, PF3_Y + 5, 5.2],
              [-380, PF3_Y + 5, 5.2],
            ])}
            fill="#F5B700"
          />

          {/* ==================== LANE 3: FALLBACK (WARM SAND/AMBER #FEF3C7 + #F59E0B) ==================== */}
          <g opacity={stage === "fallback" ? 1 : 0.6}>
            <ShadedIsoBox
              x={-380}
              y={L3_Y - 10}
              z={0}
              w={760}
              d={20}
              h={2.4}
              top={isOps ? "#2C2618" : "#FEF3C7"}
              left={isOps ? "#1F1A10" : "#FDE68A"}
              right={isOps ? "#17130B" : "#FCD34D"}
            />
            {Array.from({ length: 34 }, (_, i) => -350 + i * 21).map((sx) => (
              <polygon
                key={`s3-${sx}`}
                points={pts([
                  [sx, L3_Y - 8, 2.6],
                  [sx + 4, L3_Y - 8, 2.6],
                  [sx + 4, L3_Y + 8, 2.6],
                  [sx, L3_Y + 8, 2.6],
                ])}
                fill="#B45309"
                opacity={0.45}
              />
            ))}
            {[-4.5, 4.5].map((off) => {
              const [x1, y1] = iso(-380, L3_Y + off, 3.2);
              const [x2, y2] = iso(380, L3_Y + off, 3.2);
              return (
                <line
                  key={`r3-${off}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stage === "fallback" ? "#F59E0B" : "#94A3B8"}
                  strokeWidth={stage === "fallback" ? "2" : "1.5"}
                />
              );
            })}
          </g>

          {/* ==================== TRAINS ON ALL 3 LANES ==================== */}
          {/* Lane 1: Track Train (Teal #0E7490) */}
          <motion.g
            animate={{ x: t1Dx, y: t1Dy }}
            transition={
              reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20 }
            }
            opacity={stage === "fallback" ? 0.55 : 1}
          >
            <g transform={`translate(${iso(0, L1_Y, 0)[0] - OX}, ${iso(0, L1_Y, 0)[1] - OY})`}>
              <IsometricMiniConsist
                stripe="#0E7490"
                roofColor="#F8FAFC"
                sideColor="#DCEBF2"
                frontColor="#BFD8E4"
                headlightOn={stage === "track" || stage === "transfer"}
                headlightColor="#FEF08A"
              />
            </g>
          </motion.g>

          {/* Lane 2: Transfer Train (Sky-Blue #0284C7 — moves in Transfer, clears before Fallback) */}
          <motion.g
            animate={{ x: t2Dx, y: t2Dy }}
            transition={
              reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20 }
            }
            opacity={stage === "fallback" ? 0.5 : stage === "track" ? 0.65 : 1}
          >
            <g transform={`translate(${iso(0, L2_Y, 0)[0] - OX}, ${iso(0, L2_Y, 0)[1] - OY})`}>
              <IsometricMiniConsist
                stripe="#0284C7"
                roofColor="#F1F5F9"
                sideColor="#CBD5E1"
                frontColor="#94A3B8"
                headlightOn={stage === "transfer"}
                headlightColor="#BAE6FD"
              />
            </g>
          </motion.g>

          {/* Lane 3: Fallback Train (Amber #F59E0B) */}
          <motion.g
            animate={{ x: t3Dx, y: t3Dy }}
            transition={
              reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20 }
            }
            opacity={stage === "fallback" ? 1 : 0.6}
          >
            <g transform={`translate(${iso(0, L3_Y, 0)[0] - OX}, ${iso(0, L3_Y, 0)[1] - OY})`}>
              <IsometricMiniConsist
                stripe="#F59E0B"
                roofColor="#FEF3C7"
                sideColor="#FDE68A"
                frontColor="#F59E0B"
                headlightOn={stage === "fallback"}
                headlightColor="#FDE047"
              />
            </g>
          </motion.g>

          {/* ==================== ELEVATED CONNECTING FOOTBRIDGE & OHE PORTALS ==================== */}
          {/* Footbridge spanning all 3 lanes at X = -12..+12 */}
          <ShadedIsoBox
            x={-11}
            y={-44}
            z={21}
            w={22}
            d={88}
            h={3}
            top={isOps ? "#334155" : "#F8FAFC"}
            left={isOps ? "#1E293B" : "#CBD5E1"}
            right={isOps ? "#0F172A" : "#94A3B8"}
          />

          {/* Animated Transfer Arc over Footbridge when Transfer tab is active */}
          {stage === "transfer" && (
            <path
              d={`M ${iso(0, L1_Y, 24)[0]} ${iso(0, L1_Y, 24)[1]} Q ${iso(-8, PF12_Y, 36)[0]} ${iso(-8, PF12_Y, 36)[1]} ${iso(10, L2_Y, 24)[0]} ${iso(10, L2_Y, 24)[1]}`}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2.2"
              strokeDasharray="4 3"
            />
          )}

          {/* Steel OHE Portal Frames at X = -115 and +115 */}
          {[-115, 115].map((px) => {
            const [lx1, ly1] = iso(px, -46, 0);
            const [lx2, ly2] = iso(px, -46, 28);
            const [rx1, ry1] = iso(px, 46, 0);
            const [rx2, ry2] = iso(px, 46, 28);
            return (
              <g key={`ohe-${px}`} stroke="#64748B" strokeWidth="1.6">
                <line x1={lx1} y1={ly1} x2={lx2} y2={ly2} />
                <line x1={rx1} y1={ry1} x2={rx2} y2={ry2} />
                <line x1={lx2} y1={ly2} x2={rx2} y2={ry2} />
              </g>
            );
          })}

          {/* 3-Aspect Mini Signal Masts */}
          {[
            { x: 92, y: L1_Y - 12, color: stage === "track" ? "#10B981" : "#64748B" },
            { x: 92, y: L2_Y - 12, color: stage === "transfer" ? "#0284C7" : "#64748B" },
            { x: 92, y: L3_Y + 12, color: stage === "fallback" ? "#F59E0B" : "#64748B" },
          ].map((sig, idx) => {
            const [b1, b2] = iso(sig.x, sig.y, 0);
            const [t1, t2] = iso(sig.x, sig.y, 19);
            return (
              <g key={`sig-${idx}`}>
                <line x1={b1} y1={b2} x2={t1} y2={t2} stroke="#334155" strokeWidth="2" />
                <circle cx={t1} cy={t2} r={3.6} fill="#0F172A" />
                <circle cx={t1} cy={t2} r={2.2} fill={sig.color} />
              </g>
            );
          })}
        </svg>

        {/* Crisp HTML DOM Overlay Badges (PF 1, PF 2, PF 3 + Active Status Pill) */}
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-white/95 px-2.5 py-0.5 font-mono text-[10px] font-bold shadow-xs"
          style={{
            left: `${(pillAnchor[0] / 560) * 100}%`,
            top: `${(pillAnchor[1] / 245) * 100}%`,
            borderColor: activeColor,
            color: stage === "fallback" ? "#B45309" : "#0F172A",
          }}
        >
          {dynamicReadout}
        </div>

        {[
          { label: station ? `PF 1 · ${station}` : "PF 1", pos: pf1Pos },
          { label: "PF 2", pos: pf2Pos },
          { label: "PF 3", pos: pf3Pos },
        ].map((p) => (
          <span
            key={p.label}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-white/85 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-700 shadow-2xs"
            style={{
              left: `${(p.pos[0] / 560) * 100}%`,
              top: `${(p.pos[1] / 245) * 100}%`,
            }}
          >
            {p.label}
          </span>
        ))}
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
