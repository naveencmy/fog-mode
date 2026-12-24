import type { RiskStatus } from "@/types/api";

const KNOWN_TRAIN_NAMES: Record<string, string> = {
  "11013": "Coimbatore – LTT Express",
  "12002": "Bhopal Shatabdi Express",
  "12004": "Lucknow Swarna Shatabdi",
  "12023": "Patna Jan Shatabdi",
  "12138": "Punjab Mail",
  "12229": "Lucknow Mail",
  "12230": "Lucknow Mail",
  "12259": "Sealdah Duronto Express",
  "12269": "Chennai – Hazrat Nizamuddin Duronto",
  "12301": "Howrah Rajdhani Express",
  "12302": "New Delhi Rajdhani Express",
  "12310": "Rajendra Nagar Rajdhani",
  "12311": "Netaji Express",
  "12314": "Sealdah Rajdhani Express",
  "12321": "Howrah – Mumbai Mail",
  "12382": "Poorva Express",
  "12417": "Prayagraj Express",
  "12418": "Prayagraj Express",
  "12419": "Gomti Express",
  "12420": "Gomti Express",
  "12423": "Dibrugarh Rajdhani Express",
  "12424": "Dibrugarh Rajdhani Express",
  "12430": "Lucknow AC Superfast",
  "12451": "Shram Shakti Express",
  "12452": "Shram Shakti Express",
  "12555": "Gorakhdham Superfast Express",
  "12556": "Gorakhdham Superfast Express",
  "12559": "Shiv Ganga Express",
  "12560": "Shiv Ganga Express",
  "12603": "Hyderabad Superfast Express",
  "12615": "Grand Trunk Express",
  "12618": "Mangala Lakshadweep Express",
  "12621": "Tamil Nadu Express",
  "12622": "Tamil Nadu Express",
  "12639": "Brindavan Express",
  "12672": "Nilagiri Express",
  "12674": "Cheran Superfast Express",
  "12676": "Kovai Express",
  "12926": "Paschim Express",
  "12952": "Mumbai Tejas Rajdhani",
  "12954": "August Kranti Rajdhani",
  "13352": "Dhanbad – Alappuzha Express",
  "16031": "Andaman Express",
  "16160": "Mangalore – Chennai Egmore Express",
  "16526": "Island Express",
  "22301": "Howrah – New Jalpaiguri Vande Bharat",
  "22416": "New Delhi – Varanasi Vande Bharat",
  "22436": "Varanasi Vande Bharat Express",
  "22640": "Alappuzha – Chennai Superfast",
};

const KNOWN_STATION_NAMES: Record<string, string> = {
  AGC: "Agra Cantt",
  BRC: "Vadodara Jn",
  BZA: "Vijayawada Jn",
  CNB: "Kanpur Central",
  GZB: "Ghaziabad Jn",
  HWH: "Howrah Junction",
  LKO: "Lucknow Charbagh",
  MAS: "MGR Chennai Central",
  MS: "Chennai Egmore",
  NDLS: "New Delhi",
  PRYJ: "Prayagraj Jn",
};

export function getKnownTrainDirectory(): Array<{ number: string; name: string }> {
  return Object.entries(KNOWN_TRAIN_NAMES).map(([number, name]) => ({ number, name }));
}

export function formatTrainLabel(
  trainNo?: string | null,
  explicitName?: string | null,
): { name: string; number: string } {
  const cleanNo = trainNo?.trim() ?? "";
  return {
    name: resolveTrainName(cleanNo, explicitName),
    number: cleanNo,
  };
}

export function resolveTrainName(trainNo?: string | null, explicitName?: string | null): string {
  const cleanNo = trainNo?.trim() ?? "";
  if (cleanNo && KNOWN_TRAIN_NAMES[cleanNo]) {
    return KNOWN_TRAIN_NAMES[cleanNo];
  }
  let cleanExplicit = explicitName?.trim() ?? "";
  if (cleanExplicit) {
    // Strip any duplicate train number prefix/suffix (e.g. "12560 Shiv Ganga Exp" -> "Shiv Ganga Exp")
    if (cleanNo) {
      const escaped = cleanNo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      cleanExplicit = cleanExplicit
        .replace(new RegExp(`^${escaped}\\s*[-·:]?\\s*`, "i"), "")
        .replace(new RegExp(`\\s*[-·:]?\\s*${escaped}$`, "i"), "")
        .trim();
    }
    if (cleanExplicit) {
      const expanded = cleanExplicit
        .replace(/\bSF\s+EXPRES?\b/gi, "Superfast Express")
        .replace(/\bEXPRES?\b/gi, "Express")
        .replace(/\bEXP\b/gi, "Express");
      return expanded
        .split(/\s+/)
        .map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toUpperCase()))
        .join(" ");
    }
  }
  if (!cleanNo) return "Selected Train";
  return "Connecting Express";
}

export function humanizeRiskExplanation(
  rawExplanation: string | null | undefined,
  params: {
    train1Name: string;
    train2Name: string;
    stationName: string;
    isCritical?: boolean;
  },
): string {
  const raw = rawExplanation?.trim() ?? "";
  const match = raw.match(
    /Platform\s+(\w+)\s+to\s+(\w+)\s+transfer\s+walk:\s*(\d+)m\s+base(?:\s+Mobility\s+adjustment\s*\(([^,)]+)[^)]*\):\s*(\d+)m\s+adjusted\s+transfer)?/i,
  );
  if (match) {
    const [, pf1, pf2, baseM, mobRaw, adjM] = match;
    const mins = adjM ?? baseM;
    const mobPhrase = mobRaw ? ` with ${mobRaw.trim().toLowerCase()}` : "";
    return params.isCritical
      ? `Moving between Platform ${pf1} and Platform ${pf2} takes about ${mins} mins${mobPhrase} — too tight for your current delay.`
      : `Moving between Platform ${pf1} and Platform ${pf2} takes about ${mins} mins${mobPhrase}.`;
  }
  if (!raw || /mobility adjustment|base|adjusted transfer|remaining buffer/i.test(raw)) {
    return params.isCritical
      ? `${params.train1Name} is delayed approaching ${params.stationName}, making the transfer to ${params.train2Name} unlikely.`
      : `Tracking ${params.train1Name} into ${params.stationName} for your connection to ${params.train2Name}.`;
  }
  return raw;
}

export function resolveStationDisplayName(
  stationCode?: string | null,
  explicitName?: string | null,
): string {
  const cleanExplicit = explicitName?.trim();
  if (cleanExplicit) {
    if (cleanExplicit === cleanExplicit.toUpperCase()) {
      return cleanExplicit.toLowerCase().replace(/\b([a-z])/g, (_, ch: string) => ch.toUpperCase());
    }
    return cleanExplicit;
  }
  const code = stationCode?.trim().toUpperCase() ?? "";
  if (!code) return "Transfer Junction";
  return KNOWN_STATION_NAMES[code] ?? code;
}

export interface NlpConclusion {
  verdict: "Yes, comfortably" | "Tight connection" | "Unlikely";
  badgeLabel: "Safe" | "Tight" | "Critical";
  tone: "safe" | "at_risk" | "critical";
  headline: string;
  why: string;
  action: string;
  walkCue: string;
}

export function buildNlpConclusion(params: {
  status: RiskStatus;
  stationName: string;
  inFogCorridor?: boolean;
  velocityKmh?: number | null;
  remainingBufferMins?: number | null;
  transferWalkMins?: number | null;
  fallbackTrainName?: string | null;
}): NlpConclusion {
  const {
    status,
    stationName,
    inFogCorridor = false,
    velocityKmh = null,
    remainingBufferMins = null,
    transferWalkMins = null,
    fallbackTrainName = null,
  } = params;

  const walkMins =
    typeof transferWalkMins === "number" && Number.isFinite(transferWalkMins)
      ? Math.max(2, Math.round(transferWalkMins))
      : 8;

  const walkCue =
    status === "CRITICAL"
      ? "Hurry: very tight platform change"
      : status === "AT_RISK" || walkMins >= 10
        ? `Brisk ${walkMins}-min platform walk`
        : `Easy ${walkMins}-min walk`;

  const slowFog =
    inFogCorridor || (typeof velocityKmh === "number" && velocityKmh > 0 && velocityKmh < 40);

  if (status === "CRITICAL" || (typeof remainingBufferMins === "number" && remainingBufferMins < 0)) {
    return {
      verdict: "Unlikely",
      badgeLabel: "Critical",
      tone: "critical",
      headline: "High chance of missing your connecting train. We've found the next best train from this station.",
      why: slowFog
        ? `Heavy winter fog near ${stationName} has slowed your inbound train, leaving too little time to change platforms.`
        : `Inbound delays near ${stationName} leave too little time for a safe platform transfer.`,
      action: fallbackTrainName
        ? `Plan to board ${fallbackTrainName} from ${stationName}, or check with the station enquiry counter.`
        : `Use the backup train suggestions below or stay inside the ${stationName} concourse and ask station staff.`,
      walkCue,
    };
  }

  if (status === "AT_RISK" || (typeof remainingBufferMins === "number" && remainingBufferMins <= 12)) {
    return {
      verdict: "Tight connection",
      badgeLabel: "Tight",
      tone: "at_risk",
      headline: slowFog
        ? `The train is moving slowly due to heavy fog traffic near ${stationName}.`
        : "Your connection is tight — you'll have very little time to change platforms. Consider the backup train below.",
      why: slowFog
        ? `Dense fog near ${stationName} is slowing corridor traffic, trimming your platform-change margin.`
        : `Your arrival at ${stationName} is close to your next train's departure, so every minute on the footbridge counts.`,
      action: fallbackTrainName
        ? `Keep luggage ready before ${stationName}, and keep ${fallbackTrainName} saved as your backup.`
        : `Keep your bags ready before arriving at ${stationName} and head straight to the connecting platform.`,
      walkCue,
    };
  }

  return {
    verdict: "Yes, comfortably",
    badgeLabel: "Safe",
    tone: "safe",
    headline: "Everything is on track. You'll have plenty of time to catch your next train comfortably.",
    why: inFogCorridor
      ? `Light mist near ${stationName} is being monitored, and your train still has a healthy arrival cushion.`
      : `Your inbound train is running smoothly toward ${stationName} with plenty of time for your platform walk.`,
    action: `Proceed at a relaxed pace when you reach ${stationName} — no backup action needed right now.`,
    walkCue,
  };
}

