import { ChevronDown, ChevronUp, Info, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequestWithMeta, getApiBaseUrl } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SystemMessage } from "@/components/ui/system-message";

export interface RecoverySuggestionItem {
  id: string;
  kind: string;
  title: string;
  why: string;
  trainNo?: string | null;
  interceptStation?: string | null;
  p50SlackMins: number;
  p90SlackMins: number;
  arrivalProbability: number;
  policyFlags: string[];
  authorityNotice: string;
}

export interface RecoverySnapshotResponse {
  snapshot_id: string;
  computed_at: string;
  expires_at: string;
  data_freshness_ms: number;
  confidence_band: "HIGH" | "DEGRADED" | "ABSTAIN";
  policy_flags: string[];
  suggestions: RecoverySuggestionItem[];
  math_breakdown?: {
    effectiveSpeedKmh: number;
    minimumTransferMins: number;
    fogIntensity: number;
  };
}

export interface SuggestionDrawerProps {
  origin: string;
  destination: string;
  visibilityMeters?: number | null;
  walkMins?: number;
  candidates: Array<{
    id: string;
    kind: string;
    title: string;
    trainNo?: string | null;
    p50SlackMins: number;
    p90SlackMins: number;
    hoursToDeparture?: number;
  }>;
  onOpenAboutTerms: () => void;
}

export function SuggestionDrawer({
  origin,
  destination,
  visibilityMeters,
  walkMins = 5,
  candidates,
  onOpenAboutTerms,
}: SuggestionDrawerProps) {
  const [snapshot, setSnapshot] = useState<RecoverySnapshotResponse | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    const baseUrl = getApiBaseUrl();
    if (!baseUrl || !origin) return;
    const controller = new AbortController();
    const idemKey = `rec-${origin}-${destination}-${candidates.map((c) => c.id).join("_")}`;

    void apiRequestWithMeta<RecoverySnapshotResponse>("/v1/suggestions/recovery", {
      method: "POST",
      body: {
        idempotencyKey: idemKey,
        origin,
        destination,
        visibilityMeters: visibilityMeters ?? 1000,
        walkMins,
        fobStairs: 1,
        candidates,
      },
      signal: controller.signal,
    })
      .then((res) => {
        setSnapshot(res.data);
        setErrorText(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setErrorText(err instanceof Error ? err.message : "Recovery solver unavailable");
      });

    return () => controller.abort();
  }, [origin, destination, visibilityMeters, walkMins, JSON.stringify(candidates)]);

  if (!snapshot && !errorText) return null;

  return (
    <Card className="border-[var(--border)] bg-[var(--surface)]">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base">Recovery &amp; Catch-Up Advisory</CardTitle>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Onward backup options if fog delays your train
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {snapshot && (
              <Badge
                tone={
                  snapshot.confidence_band === "HIGH"
                    ? "safe"
                    : snapshot.confidence_band === "DEGRADED"
                      ? "at_risk"
                      : "critical"
                }
              >
                {snapshot.confidence_band === "HIGH"
                  ? "Live"
                  : snapshot.confidence_band === "DEGRADED"
                    ? "Delayed"
                    : "Standby"}
              </Badge>
            )}
            <button
              type="button"
              onClick={onOpenAboutTerms}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-1 text-[11px] font-semibold text-[var(--action)] hover:underline"
            >
              <Info className="h-3 w-3" aria-hidden="true" />
              <span>About &amp; Terms</span>
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {snapshot && snapshot.confidence_band !== "HIGH" && (
          <SystemMessage
            variant={snapshot.confidence_band === "ABSTAIN" ? "error" : "warning"}
            fill
            cta={{ label: "Check Station Enquiry", onClick: onOpenAboutTerms }}
          >
            {snapshot.confidence_band === "ABSTAIN"
              ? "Live schedule updates are paused right now. Please confirm onward platforms at the station enquiry counter."
              : "Live train updates are slightly delayed. Please double-check platform announcements at the station."}
          </SystemMessage>
        )}

        {errorText && (
          <SystemMessage
            variant="action"
            fill
            cta={{ label: "Check Station Enquiry", onClick: onOpenAboutTerms }}
          >
            Backup train suggestions are on standby. Please verify onward options at station enquiry.
          </SystemMessage>
        )}

        {snapshot?.suggestions.slice(0, 3).map((item, idx) => {
          const isOpen = expandedId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-mist)]/40 p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[var(--action)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {idx === 0 ? "PRIMARY" : `ALT ${idx}`}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text)]">{item.title}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{item.why}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : item.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  <span>Math &amp; Rules</span>
                  {isOpen ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {item.policyFlags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text)]"
                  >
                    {flag}
                  </span>
                ))}
              </div>

              {isOpen && (
                <div className="mt-2.5 space-y-1.5 border-t border-[var(--border)] pt-2 text-xs text-[var(--text-muted)]">
                  <div className="flex flex-wrap gap-4 font-mono tabular-nums">
                    <span>P50 slack: {item.p50SlackMins}m</span>
                    <span>P90 slack: {item.p90SlackMins}m</span>
                    <span>Arrival prob: {Math.round(item.arrivalProbability * 100)}%</span>
                    {snapshot.math_breakdown && (
                      <span>Eff speed: {snapshot.math_breakdown.effectiveSpeedKmh} km/h</span>
                    )}
                  </div>
                  <p className="flex items-center gap-1.5 text-[11px] text-[var(--text)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--action)]" />
                    <span>{item.authorityNotice}</span>
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
