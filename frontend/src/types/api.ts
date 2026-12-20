export type MobilityLevel = "SOLO" | "HEAVY_LUGGAGE" | "ELDERLY_WHEELCHAIR";

export type LambdaMobility = "standard" | "luggage" | "wheelchair";

export type RiskStatus = "SAFE" | "AT_RISK" | "CRITICAL";

export type AvailabilitySource = "LIVE" | "DEMO_INVENTORY" | "UNKNOWN";

export interface LambdaTripPayload {
  tripId: string;
  train1No: string;
  train2No: string;
  stationCode: string;
  fromPlatform: number;
  toPlatform: number;
  estimatedArrival: string;
  scheduledDeparture: string;
  mobility: LambdaMobility;
  recentSpeedsKmh: number[];
  inFogCorridor: boolean;
  currentHourIst: number;
  stationName?: string;
  lat?: number;
  lon?: number;
  forceAlert?: boolean;
  train1Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
  train2Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
}

export interface TrainLocationTelemetry {
  lat: number | null;
  lon: number | null;
  source: string;
  currentStation?: string;
}

export interface BackendTelemetry {
  weatherSource?: string;
  visibilityMeters?: number;
  railSource?: string;
  speedSource?: string;
  trainLocation?: TrainLocationTelemetry;
  engineVersion?: string;
  dynamoState?: string;
  eventBridgeSchedule?: string;
  secretsLoaded?: boolean;
  secretsSource?: string;
  [key: string]: unknown;
}

export interface RawApiSnapshot {
  request: unknown;
  response: unknown;
  timestamp: string;
}

export interface ApiResponseMeta<T = unknown> {
  data: T;
  latencyMs: number;
  rawRequest: unknown;
  rawResponse: unknown;
}

export interface TripRecord {
  trip_id: string;
  train_1: string;
  train_2: string;
  interchange_station: string;
  mobility_level: MobilityLevel;
  journey_date?: string | null;
  train_1_name?: string | null;
  train_2_name?: string | null;
  scheduled_arrival?: string | null;
  scheduled_departure?: string | null;
  platform_1?: string | null;
  platform_2?: string | null;
  from_platform?: number | null;
  to_platform?: number | null;
}

export interface VelocityHistoryPoint {
  timestamp: string;
  velocity_kmh: number;
}

export interface RiskAssessment {
  trip_id?: string;
  status: RiskStatus;
  remaining_buffer_min: number;
  raw_buffer_min: number | null;
  transfer_requirement_min: number | null;
  predicted_delay_min: number | null;
  platform_penalty_mins?: number | null;
  mobility_factor: number | null;
  fog_velocity_kmh: number | null;
  last_updated_at: string;
  is_simulated: boolean;
  risk_score?: number | null;
  reasons?: string[] | null;
  explanation?: string | null;
  data_source?: string | null;
  monitoring_state?: string | null;
  simulated_delay_min?: number | null;
  train_1_arrival_time?: string | null;
  train_2_departure_time?: string | null;
  train_1_platform?: string | null;
  train_2_platform?: string | null;
  journey_progress?: string | null;
  velocity_history?: VelocityHistoryPoint[] | null;
  fallbacks?: FallbackOption[] | null;
  train1Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
  train2Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
  telemetry?: BackendTelemetry | null;
  sns_message_id?: string | null;
  alert_sent?: boolean | null;
}

export interface FallbackOption {
  id: string;
  service_type: string;
  service_number: string;
  name?: string | null;
  departure_time: string;
  platform: string | null;
  buffer_after_arrival_mins?: number | null;
  availability: string | null;
  availability_source: AvailabilitySource;
  estimated_arrival: string | null;
  is_recommended: boolean;
  operator?: string | null;
  notes?: string | null;
}

export interface CreateTripPayload {
  trip_id?: string;
  train_1: string;
  train_2: string;
  interchange_station: string;
  mobility_level: MobilityLevel;
  journey_date?: string;
  scheduled_arrival?: string;
  scheduled_departure?: string;
  preset?: "SAFE_JOURNEY" | "FOG_DEGRADATION";
  stationCode?: string;
  stationName?: string;
  lat?: number;
  lon?: number;
  fromPlatform?: number;
  toPlatform?: number;
  estimatedArrival?: string;
  scheduledDeparture?: string;
  mobility?: LambdaMobility;
  recentSpeedsKmh?: number[];
  inFogCorridor?: boolean;
  currentHourIst?: number;
  forceAlert?: boolean;
  train1Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
  train2Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
}

export interface SimulateDelayPayload {
  trip_id: string;
  delay_minutes: 0 | 10 | 25 | 45;
  scenario: "NORMAL" | "MILD_DEGRADATION" | "HIGH_RISK" | "CRITICAL_SCENARIO";
  recentSpeedsKmh?: number[];
  estimatedArrival?: string;
  scheduledDeparture?: string;
  inFogCorridor?: boolean;
  currentHourIst?: number;
  forceAlert?: boolean;
  train1Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
  train2Route?: Array<{
    code: string;
    name: string;
    lat: number;
    lng: number;
    arrival?: string | null;
    departure?: string | null;
    seq?: number;
    distanceKm?: number | null;
  }>;
}

export interface TripDashboardSnapshot {
  trip: TripRecord;
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
  lambdaPayload?: LambdaTripPayload;
  latencyMs?: number;
  rawRequest?: unknown;
  rawResponse?: unknown;
}
