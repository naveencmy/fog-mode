import type {
  AvailabilitySource,
  BackendTelemetry,
  FallbackOption,
  MobilityLevel,
  RiskAssessment,
  RiskStatus,
  TripDashboardSnapshot,
  TripRecord,
  VelocityHistoryPoint,
} from "@/types/api";

export class ResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResponseValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0) return false;
  return fallback;
}

function asPlatformLabel(rawLabel: unknown, rawNumber: unknown): string | null {
  const label = asString(rawLabel);
  if (label) return label;
  const num = asFiniteNumber(rawNumber);
  if (num !== null && num >= 0) return `PF ${Math.trunc(num)}`;
  return null;
}

export function normalizeRiskStatus(value: unknown): RiskStatus {
  const raw = asString(value)?.toUpperCase().replace(/[\s-]+/g, "_");
  if (raw === "SAFE") return "SAFE";
  if (raw === "AT_RISK") return "AT_RISK";
  if (raw === "CRITICAL") return "CRITICAL";
  throw new ResponseValidationError(
    `Invalid or missing backend risk status: "${String(value)}". Expected SAFE, AT_RISK, or CRITICAL.`,
  );
}

export function normalizeMobilityLevel(value: unknown): MobilityLevel {
  const raw = asString(value)?.toUpperCase().replace(/[\s/-]+/g, "_");
  if (raw === "SOLO" || raw === "STANDARD") return "SOLO";
  if (raw === "HEAVY_LUGGAGE" || raw === "LUGGAGE") return "HEAVY_LUGGAGE";
  if (raw === "ELDERLY_WHEELCHAIR" || raw === "WHEELCHAIR" || raw === "ELDERLY") {
    return "ELDERLY_WHEELCHAIR";
  }
  return "SOLO";
}

function normalizeAvailabilitySource(
  rawSource: unknown,
  rawAvailability: unknown,
): AvailabilitySource {
  const sourceText = `${asString(rawSource) ?? ""} ${asString(rawAvailability) ?? ""}`.toUpperCase();
  if (sourceText.includes("DEMO")) return "DEMO_INVENTORY";
  if (
    sourceText.includes("LIVE") ||
    sourceText.includes("AVAILABLE") ||
    /\d+\s*(SEATS|LEFT)/.test(sourceText)
  ) {
    return sourceText.includes("DEMO") ? "DEMO_INVENTORY" : "LIVE";
  }
  return "UNKNOWN";
}

export function validateTripRecord(
  payload: unknown,
  fallbackTrip?: Partial<TripRecord>,
): TripRecord {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Trip payload must be a JSON object.");
  }

  const tripId = asString(payload.trip_id ?? payload.tripId ?? payload.id) ?? fallbackTrip?.trip_id ?? null;
  const train1 =
    asString(payload.train_1 ?? payload.train1No ?? payload.train1) ?? fallbackTrip?.train_1 ?? null;
  const train2 =
    asString(payload.train_2 ?? payload.train2No ?? payload.train2) ?? fallbackTrip?.train_2 ?? null;
  const station =
    asString(
      payload.interchange_station ??
        payload.interchangeStation ??
        payload.stationCode ??
        payload.station_code,
    ) ??
    fallbackTrip?.interchange_station ??
    null;

  if (!tripId || !train1 || !train2 || !station) {
    throw new ResponseValidationError(
      "Trip response is missing required identifiers (trip_id, train_1, train_2, interchange_station).",
    );
  }

  const rawMobility =
    payload.mobility_level ?? payload.mobilityLevel ?? payload.mobility ?? fallbackTrip?.mobility_level;

  const fromPlatformNum =
    asFiniteNumber(payload.fromPlatform ?? payload.from_platform) ?? fallbackTrip?.from_platform ?? null;
  const toPlatformNum =
    asFiniteNumber(payload.toPlatform ?? payload.to_platform) ?? fallbackTrip?.to_platform ?? null;

  return {
    trip_id: tripId,
    train_1: train1,
    train_2: train2,
    interchange_station: station,
    mobility_level: normalizeMobilityLevel(rawMobility),
    journey_date:
      asString(payload.journey_date ?? payload.journeyDate) ?? fallbackTrip?.journey_date ?? null,
    train_1_name:
      asString(payload.train_1_name ?? payload.train1Name) ?? fallbackTrip?.train_1_name ?? null,
    train_2_name:
      asString(payload.train_2_name ?? payload.train2Name) ?? fallbackTrip?.train_2_name ?? null,
    scheduled_arrival:
      asString(payload.scheduled_arrival ?? payload.scheduledArrival ?? payload.estimatedArrival) ??
      fallbackTrip?.scheduled_arrival ??
      null,
    scheduled_departure:
      asString(payload.scheduled_departure ?? payload.scheduledDeparture) ??
      fallbackTrip?.scheduled_departure ??
      null,
    platform_1:
      asPlatformLabel(payload.platform_1 ?? payload.platform1, fromPlatformNum) ??
      fallbackTrip?.platform_1 ??
      null,
    platform_2:
      asPlatformLabel(payload.platform_2 ?? payload.platform2, toPlatformNum) ??
      fallbackTrip?.platform_2 ??
      null,
    from_platform: fromPlatformNum !== null ? Math.trunc(fromPlatformNum) : null,
    to_platform: toPlatformNum !== null ? Math.trunc(toPlatformNum) : null,
  };
}

export function validateFallbackOption(payload: unknown, index: number): FallbackOption | null {
  if (!isRecord(payload)) return null;

  const serviceNumber = asString(
    payload.service_number ?? payload.serviceNumber ?? payload.trainNo ?? payload.number,
  );
  const departureTime = asString(
    payload.departure_time ?? payload.departureTime ?? payload.departure,
  );
  if (!serviceNumber || !departureTime) return null;

  const availabilityText = asString(payload.availability);
  const source = normalizeAvailabilitySource(
    payload.availability_source ?? payload.availabilitySource ?? payload.inventory_type,
    availabilityText,
  );
  const name = asString(payload.name ?? payload.service_name ?? payload.serviceName);
  const bufferAfterArrival = asFiniteNumber(
    payload.buffer_after_arrival_mins ?? payload.bufferAfterArrivalMins,
  );

  return {
    id: asString(payload.id) ?? `${serviceNumber}-${departureTime}-${index}`,
    service_type: asString(payload.service_type ?? payload.serviceType) ?? "RAIL",
    service_number: serviceNumber,
    name,
    departure_time: departureTime,
    platform: asString(payload.platform),
    buffer_after_arrival_mins: bufferAfterArrival,
    availability: availabilityText,
    availability_source: source,
    estimated_arrival: asString(payload.estimated_arrival ?? payload.estimatedArrival),
    is_recommended: asBoolean(payload.is_recommended ?? payload.isRecommended, index === 0),
    operator: asString(payload.operator) ?? name,
    notes: asString(payload.notes),
  };
}

export function validateFallbackList(payload: unknown): FallbackOption[] {
  const rawList = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.fallbacks)
      ? payload.fallbacks
      : isRecord(payload) && Array.isArray(payload.alternatives)
        ? payload.alternatives
        : isRecord(payload) && isRecord(payload.fallback)
          ? [payload.fallback]
          : isRecord(payload) &&
              (payload.trainNo !== undefined ||
                payload.service_number !== undefined ||
                payload.serviceNumber !== undefined ||
                payload.train_no !== undefined ||
                payload.number !== undefined)
            ? [payload]
            : [];

  return rawList
    .map((item, idx) => validateFallbackOption(item, idx))
    .filter((item): item is FallbackOption => item !== null);
}

function validateVelocityHistory(raw: unknown): VelocityHistoryPoint[] | null {
  if (!Array.isArray(raw)) return null;
  const points: VelocityHistoryPoint[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const timestamp = asString(item.timestamp ?? item.time ?? item.at);
    const velocity = asFiniteNumber(item.velocity_kmh ?? item.velocityKmh ?? item.velocity);
    if (timestamp && velocity !== null) {
      points.push({ timestamp, velocity_kmh: velocity });
    }
  }
  return points.length > 0 ? points : null;
}

function validateReasons(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned = raw
    .map((item) => asString(item))
    .filter((item): item is string => item !== null);
  return cleaned.length > 0 ? cleaned : null;
}

export function validateRiskAssessment(payload: unknown): RiskAssessment {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Risk response must be a JSON object.");
  }

  const remainingBuffer = asFiniteNumber(
    payload.remaining_buffer_min ?? payload.remainingBufferMin ?? payload.effectiveBufferMins,
  );
  if (remainingBuffer === null) {
    throw new ResponseValidationError(
      "Risk response is missing numeric remaining_buffer_min / effectiveBufferMins.",
    );
  }

  const status = normalizeRiskStatus(payload.status ?? payload.risk_status ?? payload.riskStatus);
  const lastUpdatedAt =
    asString(payload.last_updated_at ?? payload.lastUpdatedAt ?? payload.updatedAt) ??
    new Date().toISOString();

  const rawScore = asFiniteNumber(payload.risk_score ?? payload.riskScore);
  const reasons = validateReasons(payload.reasons);
  const explicitExplanation = asString(payload.explanation ?? payload.reason);

  let fallbacks: FallbackOption[] | null = null;
  if (payload.fallbacks !== undefined || payload.alternatives !== undefined) {
    fallbacks = validateFallbackList(payload.fallbacks ?? payload.alternatives);
  } else if (isRecord(payload.fallback)) {
    fallbacks = validateFallbackList([payload.fallback]);
  }

  const telemetry: BackendTelemetry | null = isRecord(payload.telemetry)
    ? {
        ...(payload.telemetry as BackendTelemetry),
        ...(payload.telemetry.secretsLoaded !== undefined
          ? {
              secretsLoaded:
                typeof payload.telemetry.secretsLoaded === "boolean"
                  ? payload.telemetry.secretsLoaded
                  : undefined,
            }
          : {}),
        ...(payload.telemetry.secretsSource !== undefined
          ? {
              secretsSource: asString(payload.telemetry.secretsSource) ?? undefined,
            }
          : {}),
      }
    : null;

  const alertSent =
    typeof payload.alertSent === "boolean"
      ? payload.alertSent
      : typeof payload.alert_sent === "boolean"
        ? payload.alert_sent
        : null;

  return {
    trip_id: asString(payload.trip_id ?? payload.tripId) ?? undefined,
    status,
    remaining_buffer_min: remainingBuffer,
    raw_buffer_min: asFiniteNumber(
      payload.raw_buffer_min ?? payload.rawBufferMin ?? payload.rawBufferMins,
    ),
    transfer_requirement_min: asFiniteNumber(
      payload.transfer_requirement_min ??
        payload.transferRequirementMin ??
        payload.adjustedTransferMins,
    ),
    predicted_delay_min: asFiniteNumber(
      payload.predicted_delay_min ??
        payload.predictedDelayMin ??
        payload.fogVelocityPenaltyMins,
    ),
    platform_penalty_mins: asFiniteNumber(
      payload.platformPenaltyMins ?? payload.platform_penalty_mins,
    ),
    mobility_factor: asFiniteNumber(
      payload.mobility_factor ?? payload.mobilityFactor ?? payload.mobilityMultiplier,
    ),
    fog_velocity_kmh: asFiniteNumber(payload.fog_velocity_kmh ?? payload.fogVelocityKmh),
    last_updated_at: lastUpdatedAt,
    is_simulated: asBoolean(payload.is_simulated ?? payload.isSimulated, false),
    risk_score: rawScore !== null ? Math.min(100, Math.max(0, rawScore)) : null,
    reasons,
    explanation: explicitExplanation ?? (reasons ? reasons.join(" ") : null),
    data_source: asString(payload.data_source ?? payload.dataSource),
    monitoring_state: asString(payload.monitoring_state ?? payload.monitoringState),
    simulated_delay_min: asFiniteNumber(
      payload.simulated_delay_min ?? payload.simulatedDelayMin,
    ),
    train_1_arrival_time: asString(
      payload.train_1_arrival_time ?? payload.train1ArrivalTime ?? payload.estimatedArrival,
    ),
    train_2_departure_time: asString(
      payload.train_2_departure_time ?? payload.train2DepartureTime ?? payload.scheduledDeparture,
    ),
    train_1_platform: asPlatformLabel(
      payload.train_1_platform ?? payload.train1Platform,
      payload.fromPlatform,
    ),
    train_2_platform: asPlatformLabel(
      payload.train_2_platform ?? payload.train2Platform,
      payload.toPlatform,
    ),
    journey_progress: asString(payload.journey_progress ?? payload.journeyProgress),
    velocity_history: validateVelocityHistory(
      payload.velocity_history ?? payload.velocityHistory,
    ),
    ...(Array.isArray(payload.train1Route)
      ? { train1Route: payload.train1Route as RiskAssessment["train1Route"] }
      : {}),
    ...(Array.isArray(payload.train2Route)
      ? { train2Route: payload.train2Route as RiskAssessment["train2Route"] }
      : {}),
    fallbacks,
    telemetry,
    sns_message_id: asString(payload.snsMessageId ?? payload.sns_message_id),
    alert_sent: alertSent,
  };
}

export function validateTripDashboardSnapshot(
  payload: unknown,
  fallbackTrip?: Partial<TripRecord>,
): TripDashboardSnapshot {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Dashboard response must be a JSON object.");
  }

  const tripSource = isRecord(payload.trip) ? payload.trip : payload;
  const riskSource = isRecord(payload.risk) ? payload.risk : payload;

  const trip = validateTripRecord(tripSource, fallbackTrip);
  const risk = validateRiskAssessment(riskSource);

  let fallbacks: FallbackOption[] = [];
  if (payload.fallbacks !== undefined || payload.alternatives !== undefined) {
    fallbacks = validateFallbackList(payload.fallbacks ?? payload.alternatives);
  } else if (isRecord(payload.fallback)) {
    fallbacks = validateFallbackList([payload.fallback]);
  } else if (risk.fallbacks) {
    fallbacks = risk.fallbacks;
  }

  return { trip, risk, fallbacks };
}
