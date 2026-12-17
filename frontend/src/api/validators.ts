import type {
  AvailabilitySource,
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
  if (raw === "SOLO") return "SOLO";
  if (raw === "HEAVY_LUGGAGE") return "HEAVY_LUGGAGE";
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
  if (sourceText.includes("LIVE") || sourceText.includes("AVAILABLE") || /\d+\s*(SEATS|LEFT)/.test(sourceText)) {
    return sourceText.includes("DEMO") ? "DEMO_INVENTORY" : "LIVE";
  }
  return "UNKNOWN";
}

export function validateTripRecord(payload: unknown): TripRecord {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Trip payload must be a JSON object.");
  }

  const tripId = asString(payload.trip_id ?? payload.tripId ?? payload.id);
  const train1 = asString(payload.train_1 ?? payload.train1);
  const train2 = asString(payload.train_2 ?? payload.train2);
  const station = asString(payload.interchange_station ?? payload.interchangeStation);

  if (!tripId || !train1 || !train2 || !station) {
    throw new ResponseValidationError(
      "Trip response is missing required identifiers (trip_id, train_1, train_2, interchange_station).",
    );
  }

  return {
    trip_id: tripId,
    train_1: train1,
    train_2: train2,
    interchange_station: station,
    mobility_level: normalizeMobilityLevel(payload.mobility_level ?? payload.mobilityLevel),
    journey_date: asString(payload.journey_date ?? payload.journeyDate),
    train_1_name: asString(payload.train_1_name ?? payload.train1Name),
    train_2_name: asString(payload.train_2_name ?? payload.train2Name),
    scheduled_arrival: asString(payload.scheduled_arrival ?? payload.scheduledArrival),
    scheduled_departure: asString(payload.scheduled_departure ?? payload.scheduledDeparture),
    platform_1: asString(payload.platform_1 ?? payload.platform1),
    platform_2: asString(payload.platform_2 ?? payload.platform2),
  };
}

export function validateFallbackOption(payload: unknown, index: number): FallbackOption | null {
  if (!isRecord(payload)) return null;

  const serviceNumber = asString(payload.service_number ?? payload.serviceNumber ?? payload.number);
  const departureTime = asString(payload.departure_time ?? payload.departureTime);
  if (!serviceNumber || !departureTime) return null;

  const availabilityText = asString(payload.availability);
  const source = normalizeAvailabilitySource(
    payload.availability_source ?? payload.availabilitySource ?? payload.inventory_type,
    availabilityText,
  );

  return {
    id: asString(payload.id) ?? `${serviceNumber}-${departureTime}-${index}`,
    service_type: asString(payload.service_type ?? payload.serviceType) ?? "RAIL",
    service_number: serviceNumber,
    departure_time: departureTime,
    platform: asString(payload.platform),
    availability: availabilityText,
    availability_source: source,
    estimated_arrival: asString(payload.estimated_arrival ?? payload.estimatedArrival),
    is_recommended: asBoolean(payload.is_recommended ?? payload.isRecommended, index === 0),
    operator: asString(payload.operator),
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

export function validateRiskAssessment(payload: unknown): RiskAssessment {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Risk response must be a JSON object.");
  }

  const remainingBuffer = asFiniteNumber(
    payload.remaining_buffer_min ?? payload.remainingBufferMin,
  );
  if (remainingBuffer === null) {
    throw new ResponseValidationError("Risk response is missing numeric remaining_buffer_min.");
  }

  const status = normalizeRiskStatus(payload.status ?? payload.risk_status ?? payload.riskStatus);
  const lastUpdatedAt =
    asString(payload.last_updated_at ?? payload.lastUpdatedAt) ?? new Date().toISOString();

  const rawScore = asFiniteNumber(payload.risk_score ?? payload.riskScore);
  const rawFallbacks = payload.fallbacks ?? payload.alternatives;

  return {
    trip_id: asString(payload.trip_id ?? payload.tripId) ?? undefined,
    status,
    remaining_buffer_min: remainingBuffer,
    raw_buffer_min: asFiniteNumber(payload.raw_buffer_min ?? payload.rawBufferMin),
    transfer_requirement_min: asFiniteNumber(
      payload.transfer_requirement_min ?? payload.transferRequirementMin,
    ),
    predicted_delay_min: asFiniteNumber(payload.predicted_delay_min ?? payload.predictedDelayMin),
    mobility_factor: asFiniteNumber(payload.mobility_factor ?? payload.mobilityFactor),
    fog_velocity_kmh: asFiniteNumber(payload.fog_velocity_kmh ?? payload.fogVelocityKmh),
    last_updated_at: lastUpdatedAt,
    is_simulated: asBoolean(payload.is_simulated ?? payload.isSimulated, false),
    risk_score: rawScore !== null ? Math.min(100, Math.max(0, rawScore)) : null,
    explanation: asString(payload.explanation ?? payload.reason),
    data_source: asString(payload.data_source ?? payload.dataSource),
    monitoring_state: asString(payload.monitoring_state ?? payload.monitoringState),
    simulated_delay_min: asFiniteNumber(
      payload.simulated_delay_min ?? payload.simulatedDelayMin,
    ),
    train_1_arrival_time: asString(payload.train_1_arrival_time ?? payload.train1ArrivalTime),
    train_2_departure_time: asString(payload.train_2_departure_time ?? payload.train2DepartureTime),
    train_1_platform: asString(payload.train_1_platform ?? payload.train1Platform),
    train_2_platform: asString(payload.train_2_platform ?? payload.train2Platform),
    journey_progress: asString(payload.journey_progress ?? payload.journeyProgress),
    velocity_history: validateVelocityHistory(
      payload.velocity_history ?? payload.velocityHistory,
    ),
    fallbacks: rawFallbacks ? validateFallbackList(rawFallbacks) : null,
  };
}

export function validateTripDashboardSnapshot(payload: unknown): TripDashboardSnapshot {
  if (!isRecord(payload)) {
    throw new ResponseValidationError("Dashboard response must be a JSON object.");
  }

  const tripSource = isRecord(payload.trip) ? payload.trip : payload;
  const riskSource = isRecord(payload.risk) ? payload.risk : payload;

  const trip = validateTripRecord(tripSource);
  const risk = validateRiskAssessment(riskSource);
  const fallbacks =
    payload.fallbacks !== undefined || payload.alternatives !== undefined
      ? validateFallbackList(payload.fallbacks ?? payload.alternatives)
      : (risk.fallbacks ?? []);

  return { trip, risk, fallbacks };
}
