import {
  Activity,
  ArrowRight,
  CloudFog,
  Compass,
  GitBranch,
  Radar,
  ShieldCheck,
  TrainFront,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { RailHeroIllustration } from "@/components/overview/RailHeroIllustration";
import { TrackEngineSchematic } from "@/components/railway/TrackEngineSchematic";
import { TrainSpeedometer } from "@/components/railway/TrainSpeedometer";
import { Badge } from "@/components/ui/badge";
import { BorderBeamSearch } from "@/components/ui/border-beam-search";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChapterScrubber, type ScrubberItem } from "@/components/ui/chapter-scrubber";
import MetroHero from "@/components/ui/scroll-locked-video-hero";
import { TrainDepartureBoard, type DepartureRow } from "@/components/ui/train-departure-board";
import { INTERCHANGE_STATIONS, TRAIN_1_OPTIONS } from "@/data/railwayReference";
import type { RiskStatus } from "@/types/api";

export interface OverviewScreenProps {
  onGoToJourney: () => void;
  onGoToRadar: () => void;
  onOpenDemoControl: () => void;
}

const PREVIEW_MODES: Array<{
  id: string;
  label: string;
  velocity: number;
  status: RiskStatus;
  transferMin: number;
}> = [
  { id: "clear", label: "Clear Corridor (96 km/h)", velocity: 96, status: "SAFE", transferMin: 12 },
  { id: "fog", label: "Fog Slowdown (44 km/h)", velocity: 44, status: "AT_RISK", transferMin: 16 },
  { id: "critical", label: "Dense Fog Hold (26 km/h)", velocity: 26, status: "CRITICAL", transferMin: 18 },
];

const PREVIEW_DEPARTURE_ROWS: DepartureRow[] = [
  { time: "06:00", destination: "22436 Vande Bharat", gate: "PF 1", status: "ON TIME" },
  { time: "08:05", destination: "12002 Shatabdi Exp", gate: "PF 2", status: "DELAYED" },
  { time: "08:30", destination: "12452 Shram Shakti", gate: "PF 6", status: "BOARDING" },
  { time: "09:15", destination: "22416 Fallback Rail", gate: "PF 7", status: "ON TIME" },
];

const SCRUBBER_CHECKPOINTS: ScrubberItem[] = [
  {
    id: "origin",
    time: "06:00",
    title: "Inbound Locomotive Dispatched",
    detail:
      "Train 12002 departs terminal under clear signaling; Kernelraise baselines scheduled arrival and raw transfer window.",
    badge: "96 km/h · SAFE",
    status: "SAFE",
  },
  {
    id: "fog-belt",
    time: "07:15",
    title: "Yamuna / Gangetic Fog Zone Entry",
    detail:
      "Cab speed drops to 44 km/h inside dense winter fog. Backend recalculates delay penalty against platform walk requirements.",
    badge: "44 km/h · AT RISK",
    status: "AT_RISK",
  },
  {
    id: "interchange",
    time: "08:22",
    title: "Interchange Switch & Platform Transfer",
    detail:
      "Mobility multiplier (1.0x / 1.3x / 1.8x) adjusts transfer requirement across footbridges and escalators at Kanpur Central.",
    badge: "Transfer Calc",
    status: "AT_RISK",
  },
  {
    id: "fallback",
    time: "08:30",
    title: "Critical Threshold & Fallback Routing",
    detail:
      "When remaining buffer drops below feasible limits, Kernelraise surfaces verified onward train and bus alternatives.",
    badge: "Fallback Ready",
    status: "CRITICAL",
  },
];

export function OverviewScreen({
  onGoToJourney,
  onGoToRadar,
  onOpenDemoControl,
}: OverviewScreenProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [previewIdx, setPreviewIdx] = useState(1);
  const [scrubberIdx, setScrubberIdx] = useState(1);
  const telemetrySectionRef = useRef<HTMLDivElement>(null);

  const preview = PREVIEW_MODES[previewIdx];

  const matchingCorridors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return TRAIN_1_OPTIONS.slice(0, 3);
    return TRAIN_1_OPTIONS.filter(
      (t) =>
        t.number.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.corridor.toLowerCase().includes(q),
    ).slice(0, 4);
  }, [searchQuery]);

  return (
    <div className="flex flex-col gap-10">
      {/* 0. Scroll-Locked Railway Cinema Hero (primary arrival centerpiece) */}
      <MetroHero
        contained
        title="KERNELRAISE"
        scrollHint="SCROLL TO SCRUB TRANSIT"
        tagline="Every winter rail connection, predicted before fog hits."
        onConfigureJourney={onGoToJourney}
        onSkipToContent={() => {
          telemetrySectionRef.current?.scrollIntoView({ behavior: "smooth" });
        }}
      />

      {/* 1. Hero Section */}
      <section ref={telemetrySectionRef} aria-labelledby="overview-hero-heading" className="grid items-center gap-8 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">Station Board · Rail Telemetry</Badge>
            <Badge tone="neutral">Interactive System Preview</Badge>
          </div>

          <h1
            id="overview-hero-heading"
            className="font-[family-name:var(--kr-font-display)] text-3xl leading-[1.12] font-bold tracking-tight text-foreground sm:text-4xl lg:text-[42px]"
          >
            Predict multi-leg rail connections before fog breaks your transfer.
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Kernelraise tracks inbound locomotive velocity through winter fog corridors, computes mobility-adjusted platform transfers, and prepares onward fallback services the moment your connection turns critical.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button size="lg" onClick={onGoToJourney}>
              <span>Configure Journey</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button size="lg" variant="secondary" onClick={onGoToRadar}>
              <Radar className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Open Live Fog Radar</span>
            </Button>
            <Button size="lg" variant="outline" onClick={onOpenDemoControl}>
              <span>Demo Control</span>
            </Button>
          </div>

          <div className="pt-2">
            <BorderBeamSearch
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Quick lookup: Shatabdi 12002, Vande Bharat 22436, Kanpur..."
              shortcutHint="Search"
              aria-label="Search monitored train corridors"
            />
            {matchingCorridors.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {matchingCorridors.map((train) => (
                  <button
                    key={train.number}
                    type="button"
                    onClick={onGoToJourney}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 font-mono text-xs text-muted-foreground transition-colors hover:border-accent/60 hover:text-foreground tabular-telemetry"
                  >
                    <TrainFront className="h-3 w-3 text-accent" aria-hidden="true" />
                    <span className="font-bold text-foreground">{train.number}</span>
                    <span>{train.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                No reference corridor matched "{searchQuery}". Use Trip Setup to enter custom train IDs.
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-6">
          <RailHeroIllustration />
        </div>
      </section>

      {/* 2. Station Departure Board Showcase & Fog Corridor Hubs */}
      <section aria-label="Station departure board and fog corridor hubs" className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TrainDepartureBoard
            title="CNB INTERCHANGE · DEPARTURE BOARD (PREVIEW)"
            rows={PREVIEW_DEPARTURE_ROWS}
          />
        </div>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="font-mono text-sm tracking-[0.14em] uppercase">
              Fog-Belt Interchange Hubs
            </CardTitle>
            <CardDescription>
              High-density winter transfer junctions supported in Trip Setup
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {INTERCHANGE_STATIONS.map((hub) => (
              <span
                key={hub.code}
                className="rounded-full border border-border bg-secondary px-3 py-1 font-mono text-xs text-foreground tabular-telemetry"
              >
                <strong className="text-ring">{hub.code}</strong> · {hub.name}
              </span>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* 3. Interactive Speedometer & Track/Engine Telemetry Preview */}
      <section aria-labelledby="overview-telemetry-heading" className="flex flex-col gap-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-xs font-bold tracking-[0.18em] text-accent uppercase">
              Interactive System Preview
            </span>
            <h2
              id="overview-telemetry-heading"
              className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-foreground"
            >
              Cab Speedometer &amp; Block Signal Schematic
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preview corridor speed">
            {PREVIEW_MODES.map((mode, idx) => (
              <Button
                key={mode.id}
                size="sm"
                variant={idx === previewIdx ? "primary" : "outline"}
                onClick={() => setPreviewIdx(idx)}
              >
                {mode.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="flex flex-col justify-between lg:col-span-4">
            <CardHeader>
              <CardTitle>Locomotive Speedometer</CardTitle>
              <CardDescription>
                Amber caution arc marks fog-restricted velocity under 55 km/h
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 items-center justify-center py-2">
              <TrainSpeedometer
                velocityKmh={preview.velocity}
                status={preview.status}
              />
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between lg:col-span-8">
            <CardHeader>
              <CardTitle>Track Block, Signal Mast &amp; Turnout Switch</CardTitle>
              <CardDescription>
                Live locomotive progression into interchange platform transfer
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TrackEngineSchematic
                train1="12002"
                train2="12452"
                station="CNB"
                status={preview.status}
                fogVelocityKmh={preview.velocity}
                transferMinutes={preview.transferMin}
              />
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 4. Core Capabilities Grid */}
      <section aria-labelledby="overview-capabilities-heading" className="flex flex-col gap-4">
        <div>
          <span className="font-mono text-xs font-bold tracking-[0.18em] text-accent uppercase">
            Operational Capabilities
          </span>
          <h2
            id="overview-capabilities-heading"
            className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-foreground"
          >
            Built for winter railway transfer decisions
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "Fog Velocity Modeling",
              desc: "Tracks real-time inbound speed degradation across fog-affected track blocks.",
              Icon: CloudFog,
            },
            {
              title: "Mobility-Aware Transfers",
              desc: "Accounts for Solo (1.0x), Heavy Luggage (1.3x), and Assisted (1.8x) station walks.",
              Icon: Compass,
            },
            {
              title: "Backend-Owned Risk",
              desc: "Zero client guesswork: SAFE, AT RISK, and CRITICAL states come straight from the risk engine.",
              Icon: ShieldCheck,
            },
            {
              title: "Contextual Fallbacks",
              desc: "Surfaces alternative onward rail and bus services with verified inventory provenance.",
              Icon: GitBranch,
            },
          ].map((cap) => {
            const Icon = cap.Icon;
            return (
              <Card key={cap.title}>
                <CardHeader>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border bg-secondary text-accent">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <CardTitle className="mt-2 text-base">{cap.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs leading-relaxed text-muted-foreground">{cap.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* 5. Corridor Checkpoint Scrubber */}
      <section aria-labelledby="overview-scrubber-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-xs font-bold tracking-[0.18em] text-accent uppercase">
              Corridor Lifecycle Scrubber
            </span>
            <h2
              id="overview-scrubber-heading"
              className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-foreground"
            >
              Inspect how fog delays cascade through an interchange
            </h2>
          </div>
          <Badge tone="neutral">
            <Activity className="h-3 w-3 text-accent" aria-hidden="true" />
            <span>Hover or arrow-key ticks</span>
          </Badge>
        </div>

        <Card className="p-5">
          <ChapterScrubber
            items={SCRUBBER_CHECKPOINTS}
            activeIndex={scrubberIdx}
            onSelect={setScrubberIdx}
            ariaLabel="Corridor lifecycle checkpoint scrubber"
          />
        </Card>
      </section>

      {/* 6. Kernelraise Station Wordmark Footer */}
      <footer className="flex flex-col items-start justify-between gap-4 rounded-[12px] border-2 border-foreground/70 bg-card px-6 py-6 sm:flex-row sm:items-center">
        <div>
          <div className="font-mono text-2xl font-bold tracking-[0.22em] text-foreground">
            KERNELRAISE
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Winter Railway Connection Risk Monitoring &amp; Fallback Dispatch Intelligence
          </p>
        </div>
        <Button onClick={onGoToJourney}>
          <span>Start Monitoring Trip</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </footer>
    </div>
  );
}
