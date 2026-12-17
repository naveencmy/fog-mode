export type MobilityLevel = "SOLO" | "HEAVY_LUGGAGE" | "ELDERLY_WHEELCHAIR";

export type RiskStatus = "SAFE" | "AT_RISK" | "CRITICAL";

export type AvailabilitySource = "LIVE" | "DEMO_INVENTORY" | "UNKNOWN";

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
  mobility_factor: number | null;
  fog_velocity_kmh: number | null;
  last_updated_at: string;
  is_simulated: boolean;
  risk_score?: number | null;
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
}

export interface FallbackOption {
  id: string;
  service_type: string;
  service_number: string;
  departure_time: string;
  platform: string | null;
  availability: string | null;
  availability_source: AvailabilitySource;
  estimated_arrival: string | null;
  is_recommended: boolean;
  operator?: string | null;
  notes?: string | null;
}

export interface CreateTripPayload {
  train_1: string;
  train_2: string;
  interchange_station: string;
  mobility_level: MobilityLevel;
  journey_date?: string;
  scheduled_arrival?: string;
  scheduled_departure?: string;
  preset?: "SAFE_JOURNEY" | "FOG_DEGRADATION";
}

export interface SimulateDelayPayload {
  trip_id: string;
  delay_minutes: 0 | 10 | 25 | 45;
  scenario: "NORMAL" | "MILD_DEGRADATION" | "HIGH_RISK" | "CRITICAL_SCENARIO";
}

export interface TrainCatalogItem {
  number: string;
  name: string;
  corridor: string;
  defaultTime: string;
  platform?: string;
}

export interface StationCatalogItem {
  code: string;
  name: string;
  region: string;
}

export interface RailwayCatalog {
  trains: TrainCatalogItem[];
  stations: StationCatalogItem[];
}

export interface TripDashboardSnapshot {
  trip: TripRecord;
  risk: RiskAssessment;
  fallbacks: FallbackOption[];
}
