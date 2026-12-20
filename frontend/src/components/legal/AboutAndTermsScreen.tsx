import { ArrowLeft, ExternalLink, Info, Scale, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface AboutAndTermsScreenProps {
  onBack?: () => void;
}

const OFFICIAL_SOURCES = [
  {
    title: "IRCTC Boarding Point Change Rules",
    desc: "Official eligibility, 24-hour cutoff, and single-change restrictions.",
    url: "https://contents.irctc.co.in/en/boardingPointChange.html",
  },
  {
    title: "IRCTC Boarding Point Change Guidelines (PDF)",
    desc: "Detailed statutory circular for online boarding station modification.",
    url: "https://contents.irctc.co.in/en/BoardingPointChangeEnglish.pdf",
  },
  {
    title: "Indian Railways Refund Rules",
    desc: "Official TDR filing timelines and refund eligibility for missed/cancelled trains.",
    url: "https://www.indianrail.gov.in/refund_Rules.html",
  },
  {
    title: "IRCTC Cancellation & TDR Rules (PDF)",
    desc: "Official cancellation slab charges and connecting-journey refund rules.",
    url: "https://contents.irctc.co.in/en/CancellationRulesforIRCTCTrain.pdf",
  },
] as const;

export function AboutAndTermsScreen({ onBack }: AboutAndTermsScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--action)]">
            Advisory Disclosure &amp; Terms
          </span>
          <h1 className="mt-1 font-[family-name:var(--kr-font-display)] text-2xl font-bold text-[var(--text)] sm:text-3xl">
            About Kernelraise &amp; Terms of Use
          </h1>
        </div>
        {onBack && (
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Workspace</span>
          </Button>
        )}
      </div>

      {/* 1. Purpose & Non-Binding Scope */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            1. Why Kernelraise Exists &amp; Non-Binding Advisory Scope
          </CardTitle>
          <CardDescription>
            Decision-support telemetry for Indian Railways winter fog and multi-leg transfers
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
          <p>
            Kernelraise (Fogline) helps passengers and rail dispatchers assess multi-leg connection
            risks during winter fog and corridor delays across Indian Railways hubs.
          </p>
          <p className="font-medium text-[var(--text)]">
            All transfer windows, catch-up routes, and recovery options are strictly advisory.
            Kernelraise never auto-books tickets, never modifies PNRs, and never guarantees seat or
            boarding authority.
          </p>
        </CardContent>
      </Card>

      {/* 2. P50 / P90 & Fog Modeling */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            2. How P50 / P90 Uncertainty &amp; Fog Models Work
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
          <p>
            Segment speeds scale dynamically with live visibility and congestion factors. Rather than
            a single optimistic ETA, the solver computes <strong>P50</strong> (median) and{" "}
            <strong>P90</strong> (conservative 90th-percentile) arrival bounds, plus station-specific
            platform walk and Foot Overbridge (FOB) buffers.
          </p>
          <p>
            When upstream weather or live rail feeds age beyond freshness thresholds, snapshots are
            marked <code className="font-mono text-xs text-[var(--text)]">DEGRADED</code> or{" "}
            <code className="font-mono text-xs text-[var(--text)]">ABSTAIN</code> rather than
            fabricating live ETAs.
          </p>
        </CardContent>
      </Card>

      {/* 3. User Agency & Safety Terms */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            3. User Agency, Safety &amp; Safe-Hold Guidance
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
          <p>
            Physical feasibility (reaching a platform before departure) is strictly separated from
            ticketing authority. Tight FOB transfers under 4 minutes are flagged{" "}
            <code className="font-mono text-xs text-[var(--text)]">HIGH_RISK_TRANSFER</code>.
          </p>
          <p>
            If no verified rail or transit option meets safety slack late at night or during severe
            weather, the system emits{" "}
            <code className="font-mono text-xs text-[var(--text)]">SAFE_HOLD_REQUIRED</code>{" "}
            advising you to remain inside the manned station concourse and contact Railway Helpline{" "}
            <strong>139</strong>.
          </p>
        </CardContent>
      </Card>

      {/* 4. Applicable Official Rules & Caveats */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Scale className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            4. Applicable Official Rules &amp; Operational Caveats
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-[var(--text-muted)]">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>24-Hour Boarding Point Cutoff:</strong> Online boarding-point changes must be
              completed before the statutory IRCTC cutoff; requests inside 24 hours are flagged{" "}
              <code className="font-mono text-xs text-[var(--text)]">CUTOFF_RISK</code>.
            </li>
            <li>
              <strong>Single-Change &amp; Forfeiture Rule:</strong> Changing a boarding point is
              permitted once and forfeits boarding rights at the original station.
            </li>
            <li>
              <strong>TTE Verification:</strong> Boarding at a downstream intercept station without
              prior authority carries penalty risk; always verify with the Travelling Ticket
              Examiner (TTE) or station supervisor (<code className="font-mono text-xs">VERIFY_WITH_TTE</code>).
            </li>
          </ul>

          <div className="pt-2">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
              5. Official IRCTC &amp; Indian Railways Sources
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {OFFICIAL_SOURCES.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-mist)]/50 p-3 transition hover:border-[var(--action)]"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--action)] group-hover:underline">
                      {src.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{src.desc}</div>
                  </div>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                </a>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

