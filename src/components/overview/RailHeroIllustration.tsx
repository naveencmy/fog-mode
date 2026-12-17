import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const ENGINES = [
  { id: "22436", name: "Vande Bharat", accent: "#e0573d", corridor: "NDLS → CNB" },
  { id: "12002", name: "Shatabdi Exp", accent: "#f3ead3", corridor: "NDLS → AGC" },
  { id: "12952", name: "Tejas Rajdhani", accent: "#4ade80", corridor: "NDLS → BRC" },
] as const;

const TRACK_SYSTEMS = [
  { id: "fog", name: "Fog Radar", color: "#c34a31", aspect: "Active Telemetry" },
  { id: "track", name: "Track Switch", color: "#16a34a", aspect: "Turnout Clear" },
  { id: "speed", name: "Speedometer", color: "#d97706", aspect: "Cab Velocity" },
  { id: "fallback", name: "Fallback Rail", color: "#ff6369", aspect: "Recovery Route" },
] as const;

export function RailHeroIllustration() {
  const reduce = useReducedMotion() ?? false;
  const [engineIdx, setEngineIdx] = useState(0);
  const [layerIdx, setLayerIdx] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (locked || reduce) return;
    const timer = window.setInterval(() => {
      setEngineIdx((n) => (n + 1) % ENGINES.length);
      setLayerIdx((n) => (n + 1) % TRACK_SYSTEMS.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [locked, reduce]);

  const activeEngine = ENGINES[engineIdx];
  const activeLayer = TRACK_SYSTEMS[layerIdx];

  return (
    <div className="relative flex flex-col gap-4 rounded-[12px] border-2 border-foreground/70 bg-card p-5 shadow-[0_20px_50px_-16px_rgba(0,0,0,0.85)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border pb-3 text-xs">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: activeLayer.color }}
            aria-hidden="true"
          />
          <span className="font-mono font-bold text-foreground tabular-telemetry">
            {activeEngine.id} · {activeEngine.name}
          </span>
        </div>
        <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
          {activeLayer.name} · {activeLayer.aspect}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-[10px] border border-border bg-background p-3">
        <svg
          viewBox="0 0 480 270"
          className="block h-auto w-full"
          role="img"
          aria-label={`Isometric railway stack showing ${activeEngine.name} connected to ${activeLayer.name}`}
        >
          <defs>
            <pattern id="kr-iso-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(176,162,132,0.1)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="480" height="270" fill="url(#kr-iso-grid)" />

          <g transform="translate(240, 200)">
            <polygon
              points="0,-46 155,0 0,46 -155,0"
              fill="#1e1810"
              stroke={activeLayer.color}
              strokeOpacity="0.8"
              strokeWidth="1.5"
            />
            <line x1="-110" y1="-10" x2="110" y2="24" stroke="#b0a284" strokeWidth="2.5" />
            <line x1="-110" y1="6" x2="110" y2="-28" stroke="#4a3f2c" strokeWidth="2" strokeDasharray="5 4" />
            {/* Marker pinned directly along (-110, -10) -> (110, 24) main track line */}
            <circle
              cx={-75 + (layerIdx / (TRACK_SYSTEMS.length - 1)) * 150}
              cy={-10 + ((-75 + (layerIdx / (TRACK_SYSTEMS.length - 1)) * 150 + 110) / 220) * 34}
              r="5.5"
              fill={activeLayer.color}
              stroke="#16120b"
              strokeWidth="1.5"
            />
          </g>

          <g transform="translate(240, 134)">
            <polygon
              points="0,-42 135,0 0,42 -135,0"
              fill="#241e13"
              stroke="rgba(243, 234, 211, 0.55)"
              strokeWidth="1.5"
            />
            <text x="0" y="-4" textAnchor="middle" fill="#f3ead3" fontSize="11" fontWeight="700">
              {activeLayer.name.toUpperCase()}
            </text>
            <text x="0" y="13" textAnchor="middle" fill="#b0a284" fontSize="9.5">
              {activeLayer.aspect}
            </text>
          </g>

          <g transform="translate(240, 66)">
            <polygon
              points="0,-38 118,0 0,38 -118,0"
              fill="#1e1810"
              stroke={activeEngine.accent}
              strokeWidth="1.75"
            />
            <text x="0" y="-4" textAnchor="middle" fill="#f3ead3" fontSize="11.5" fontWeight="700">
              ENGINE {activeEngine.id}
            </text>
            <text x="0" y="13" textAnchor="middle" fill={activeEngine.accent} fontSize="9.5" fontWeight="600">
              {activeEngine.corridor}
            </text>
          </g>

          <line
            x1="240"
            y1="104"
            x2="240"
            y2="134"
            stroke={activeEngine.accent}
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <line
            x1="240"
            y1="176"
            x2="240"
            y2="200"
            stroke={activeLayer.color}
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        </svg>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
            Locomotive Engine
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ENGINES.map((engine, idx) => {
              const active = idx === engineIdx;
              return (
                <button
                  key={engine.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setEngineIdx(idx);
                    setLocked(true);
                  }}
                  className={cn(
                    "rounded-[8px] border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-accent bg-secondary text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {engine.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase">
            Track &amp; Signal Layer
          </span>
          <div className="flex flex-wrap gap-1.5">
            {TRACK_SYSTEMS.map((layer, idx) => {
              const active = idx === layerIdx;
              return (
                <button
                  key={layer.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setLayerIdx(idx);
                    setLocked(true);
                  }}
                  className={cn(
                    "rounded-[8px] border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-accent bg-secondary text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {layer.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
