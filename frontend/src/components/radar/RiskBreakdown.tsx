import { Clock, CloudFog, Footprints, OctagonAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { RiskAssessment } from "@/types/api";

export interface RiskBreakdownProps {
  risk: RiskAssessment;
  className?: string;
}

export function RiskBreakdown({ risk, className }: RiskBreakdownProps) {
  const rawBuffer = risk.raw_buffer_min;
  const transferReq = risk.transfer_requirement_min;
  const fogPenalty = risk.predicted_delay_min;
  const effectiveBuffer = risk.remaining_buffer_min;
  const mobilityFactor = risk.mobility_factor;

  const safeDenom = Math.max(1, rawBuffer ?? 1);
  const clampPct = (value: number) => Math.min(100, Math.max(0, (value / safeDenom) * 100));

  const walkPctRaw = transferReq !== null ? clampPct(Math.max(0, transferReq)) : 0;
  const fogPctRaw = fogPenalty !== null ? clampPct(Math.max(0, fogPenalty)) : 0;
  const effectivePctRaw = effectiveBuffer > 0 ? clampPct(effectiveBuffer) : 0;

  // Keep segmented bar strictly within [0, 100]% without overflowing when penalties exceed rawBuffer
  const walkWidth = Math.min(100, walkPctRaw);
  const fogWidth = Math.min(Math.max(0, 100 - walkWidth), fogPctRaw);
  const effectiveWidth = Math.min(
    Math.max(0, 100 - walkWidth - fogWidth),
    effectivePctRaw,
  );

  const isDeficit = effectiveBuffer < 0;
  const effectiveColorClass =
    risk.status === "CRITICAL"
      ? "bg-[var(--kr-critical)]"
      : risk.status === "AT_RISK"
        ? "bg-[var(--kr-at-risk)]"
        : "bg-[var(--kr-safe)]";

  return (
    <Card className={cn("flex flex-col justify-between p-4", className)}>
      <CardHeader className="p-0 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold text-[var(--text)] sm:text-base">
            Buffer Breakdown
          </CardTitle>
          {mobilityFactor !== null ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-mist)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--action)] tabular-telemetry">
              {mobilityFactor.toFixed(1)}x walk
            </span>
          ) : null}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Raw buffer minus mobility-adjusted walk and fog penalty
        </p>
      </CardHeader>

      <CardContent className="flex flex-col gap-3 p-0">
        {/* Segmented Horizontal Bar */}
        <div className="flex flex-col gap-1.5">
          <div
            role="img"
            aria-label={`Buffer breakdown: raw ${rawBuffer !== null ? `${rawBuffer}m` : "not supplied"}, walk ${transferReq !== null ? `${transferReq}m` : "not supplied"}, fog penalty ${fogPenalty !== null ? `${fogPenalty}m` : "not supplied"}, effective ${effectiveBuffer}m`}
            className="flex h-3 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-subtle)]"
          >
            {walkWidth > 0 ? (
              <div
                style={{ width: `${walkWidth}%` }}
                className="h-full bg-[var(--action)] transition-[width] duration-300"
                title={`Platform Walk: ${transferReq}m`}
              />
            ) : null}
            {fogWidth > 0 ? (
              <div
                style={{ width: `${fogWidth}%` }}
                className="h-full bg-[var(--kr-at-risk)] transition-[width] duration-300"
                title={`Fog Penalty: ${fogPenalty}m`}
              />
            ) : null}
            {effectiveWidth > 0 ? (
              <div
                style={{ width: `${effectiveWidth}%` }}
                className={cn("h-full transition-[width] duration-300", effectiveColorClass)}
                title={`Effective Buffer: +${effectiveBuffer}m`}
              />
            ) : null}
            {isDeficit ? (
              <div
                style={{ width: `${Math.max(12, 100 - walkWidth - fogWidth)}%` }}
                className="h-full bg-[var(--kr-critical)]/80"
                title={`Buffer Deficit: ${effectiveBuffer}m`}
              />
            ) : null}
          </div>

          {isDeficit ? (
            <div className="flex items-center justify-between rounded-[8px] border border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)] px-2.5 py-1 text-xs text-[var(--kr-critical)]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Transfer Deficit</span>
              </span>
              <span className="font-mono font-bold tabular-telemetry">
                {effectiveBuffer}m
              </span>
            </div>
          ) : null}
        </div>

        {/* Formula Row */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Raw Buffer</span>
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
              {rawBuffer !== null ? `${rawBuffer}m` : "Not supplied"}
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <Footprints className="h-3 w-3 shrink-0 text-[var(--action)]" aria-hidden="true" />
              <span>Walk</span>
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
              {transferReq !== null ? `−${transferReq}m` : "—"}
            </div>
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2">
            <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <CloudFog className="h-3 w-3 shrink-0 text-[var(--kr-at-risk)]" aria-hidden="true" />
              <span>Fog Penalty</span>
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[var(--text)] tabular-telemetry">
              {fogPenalty !== null ? `−${fogPenalty}m` : "—"}
            </div>
          </div>

          <div
            className={cn(
              "rounded-[10px] border px-2.5 py-2",
              risk.status === "CRITICAL"
                ? "border-[var(--kr-critical-border)] bg-[var(--kr-critical-bg)]"
                : risk.status === "AT_RISK"
                  ? "border-[var(--kr-at-risk-border)] bg-[var(--kr-at-risk-bg)]"
                  : "border-[var(--kr-safe-border)] bg-[var(--kr-safe-bg)]",
            )}
          >
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Effective</div>
            <div
              className={cn(
                "mt-0.5 font-mono text-sm font-bold tabular-telemetry",
                risk.status === "CRITICAL"
                  ? "text-[var(--kr-critical)]"
                  : risk.status === "AT_RISK"
                    ? "text-[var(--kr-at-risk)]"
                    : "text-[var(--kr-safe)]",
              )}
            >
              {effectiveBuffer > 0 ? `+${effectiveBuffer}m` : `${effectiveBuffer}m`}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
