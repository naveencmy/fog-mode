import type { RouteStop } from "@/api/kernelraise";

export interface LiveTrainPosition {
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  currentStationCode: string;
  currentStationName: string;
  crossingSection: string;
  isSimulated: boolean;
  lastUpdated: string;
}

export interface HyperLocalWeather {
  coordKey: string;
  visibilityMeters: number;
  conditionLabel: "Dense Fog" | "Moderate Fog" | "Haze" | "Clear";
  temperatureC: number | null;
  humidityPct: number | null;
  windKmh: number | null;
  fetchedAt: number;
  isStale?: boolean;
}

interface CachedWeatherEntry {
  data: HyperLocalWeather;
  expiresAt: number;
}

export interface RailSegment {
  points: Array<[number, number]>;
}

const WEATHER_TTL_MS = 7 * 60 * 1000; // 7 minutes
const weatherCache = new Map<string, CachedWeatherEntry>();
const inFlightWeather = new Map<string, Promise<HyperLocalWeather | null>>();

const railCache = new Map<string, RailSegment[]>();
const inFlightRail = new Map<string, Promise<RailSegment[]>>();

const localityCache = new Map<string, string>();
const inFlightLocality = new Map<string, Promise<string | null>>();

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeBearingDeg(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
): number {
  const dLon = ((toLon - fromLon) * Math.PI) / 180;
  const lat1 = (fromLat * Math.PI) / 180;
  const lat2 = (toLat * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function parseMinutesOfDay(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return hh * 60 + mm;
}

function deterministicSeed(trainNo: string): number {
  let h = 0;
  for (let i = 0; i < trainNo.length; i++) {
    h = (h * 31 + trainNo.charCodeAt(i)) % 10000;
  }
  return h / 10000;
}

export interface ResolveLiveTrainParams {
  trainNo: string;
  route?: RouteStop[];
  fallbackCoords: [number, number];
  fallbackStationCode: string;
  fallbackStationName: string;
  scheduledTime?: string | null;
  liveLocation?: {
    lat?: number | null;
    lon?: number | null;
    currentStation?: string;
    speedKmh?: number | null;
    headingDeg?: number | null;
    lastUpdatedMs?: number | null;
  } | null;
  delayMins?: number | null;
  velocityKmh?: number | null;
  /** Role determines default progress direction along the corridor when schedule times are absent */
  role: "inbound" | "connecting";
  /** Current real-world timestamp in ms (Date.now()) */
  nowMs?: number;
}

function getCurrentIstMinutes(nowMs: number): number {
  // IST is strictly UTC + 5:30 (330 minutes)
  const istDate = new Date(nowMs + 330 * 60 * 1000);
  return (
    istDate.getUTCHours() * 60 +
    istDate.getUTCMinutes() +
    istDate.getUTCSeconds() / 60
  );
}

/**
 * Resolves the exact live block section (prevStation -> nextStation) for ANY train
 * using real backend telemetry or real IST clock time (no repeating loop / modulo wrap).
 */
export function resolveTrainLiveState({
  trainNo,
  route = [],
  fallbackCoords,
  fallbackStationCode,
  fallbackStationName,
  scheduledTime = null,
  liveLocation,
  delayMins = 0,
  velocityKmh = null,
  role,
  nowMs = Date.now(),
}: ResolveLiveTrainParams): LiveTrainPosition {
  const nowIso = new Date(nowMs).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const validStops = route.filter(
    (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng),
  );

  // 1. Primary: live GPS coordinates from backend when fresh (< 5 min old) & distinct from static hub
  const isTelemetryFresh =
    typeof liveLocation?.lastUpdatedMs !== "number" ||
    nowMs - liveLocation.lastUpdatedMs < 5 * 60 * 1000;
  const hasLiveGps =
    isTelemetryFresh &&
    liveLocation &&
    typeof liveLocation.lat === "number" &&
    typeof liveLocation.lon === "number" &&
    Number.isFinite(liveLocation.lat) &&
    Number.isFinite(liveLocation.lon);
  const liveDistFromHub = hasLiveGps
    ? haversineKm(
        liveLocation!.lat!,
        liveLocation!.lon!,
        fallbackCoords[0],
        fallbackCoords[1],
      )
    : 0;

  if (hasLiveGps && (validStops.length < 2 || liveDistFromHub > 1.0)) {
    let heading = liveLocation!.headingDeg ?? 45;
    let crossingSection = liveLocation!.currentStation ?? fallbackStationName;

    if (validStops.length >= 2) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < validStops.length - 1; i++) {
        const midLat = (validStops[i].lat + validStops[i + 1].lat) / 2;
        const midLng = (validStops[i].lng + validStops[i + 1].lng) / 2;
        const d = haversineKm(liveLocation!.lat!, liveLocation!.lon!, midLat, midLng);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const segA = validStops[bestIdx];
      const segB = validStops[bestIdx + 1];
      if (typeof liveLocation!.headingDeg !== "number") {
        heading = computeBearingDeg(segA.lat, segA.lng, segB.lat, segB.lng);
      }
      crossingSection = `${segA.name} → ${segB.name}`;
    }

    return {
      lat: liveLocation!.lat!,
      lng: liveLocation!.lon!,
      speedKmh:
        typeof liveLocation!.speedKmh === "number"
          ? liveLocation!.speedKmh
          : typeof velocityKmh === "number"
            ? velocityKmh
            : 64,
      headingDeg: heading,
      currentStationCode: liveLocation!.currentStation ?? fallbackStationCode,
      currentStationName: liveLocation!.currentStation ?? fallbackStationName,
      crossingSection,
      isSimulated: false,
      lastUpdated: nowIso,
    };
  }

  // 2. Real IST Clock + Schedule + Delay interpolation (strictly clamped 0..1, no modulo wrap)
  if (validStops.length >= 2) {
    const nowIstMins = getCurrentIstMinutes(nowMs);
    const effectiveDelay = typeof delayMins === "number" ? delayMins : 0;

    // Build monotonic timetable minutes across stops (handling overnight midnight crossings)
    const stopTimes: Array<{ arr: number | null; dep: number | null }> = [];
    let dayOffset = 0;
    let prevTime = -1;
    for (const s of validStops) {
      let arr = parseMinutesOfDay(s.arrival);
      let dep = parseMinutesOfDay(s.departure);
      if (arr !== null) {
        arr += dayOffset;
        if (prevTime >= 0 && arr < prevTime - 60) {
          dayOffset += 1440;
          arr += 1440;
        }
        prevTime = arr;
      }
      if (dep !== null) {
        dep += dayOffset;
        if (prevTime >= 0 && dep < prevTime - 60) {
          dayOffset += 1440;
          dep += 1440;
        }
        prevTime = dep;
      }
      stopTimes.push({ arr, dep });
    }

    const firstTime = stopTimes[0].dep ?? stopTimes[0].arr;
    const lastTime =
      stopTimes[stopTimes.length - 1].arr ?? stopTimes[stopTimes.length - 1].dep;

    if (firstTime !== null && lastTime !== null && lastTime > firstTime) {
      // Align current IST clock into the journey's overnight window if needed
      let adjNow = nowIstMins;
      if (lastTime > 1440 && adjNow < firstTime - 180) {
        adjNow += 1440;
      }

      const startDelayed = firstTime + effectiveDelay;
      const endDelayed = lastTime + effectiveDelay;

      if (adjNow <= startDelayed) {
        const s0 = validStops[0];
        const s1 = validStops[1];
        return {
          lat: s0.lat,
          lng: s0.lng,
          speedKmh: 0,
          headingDeg: computeBearingDeg(s0.lat, s0.lng, s1.lat, s1.lng),
          currentStationCode: s0.code,
          currentStationName: s0.name,
          crossingSection: `At ${s0.name} (Scheduled)`,
          isSimulated: true,
          lastUpdated: nowIso,
        };
      }

      if (adjNow >= endDelayed) {
        const sPrev = validStops[validStops.length - 2];
        const sLast = validStops[validStops.length - 1];
        return {
          lat: sLast.lat,
          lng: sLast.lng,
          speedKmh: 0,
          headingDeg: computeBearingDeg(sPrev.lat, sPrev.lng, sLast.lat, sLast.lng),
          currentStationCode: sLast.code,
          currentStationName: sLast.name,
          crossingSection: `Arrived ${sLast.name}`,
          isSimulated: true,
          lastUpdated: nowIso,
        };
      }

      // Find exact segment [i -> i+1] that adjNow falls into
      for (let i = 0; i < validStops.length - 1; i++) {
        const tA = (stopTimes[i].dep ?? stopTimes[i].arr ?? firstTime) + effectiveDelay;
        const tB = (stopTimes[i + 1].arr ?? stopTimes[i + 1].dep ?? lastTime) + effectiveDelay;
        if (adjNow >= tA && adjNow <= tB) {
          const frac = Math.max(0, Math.min(1, (adjNow - tA) / Math.max(1, tB - tA)));
          const sA = validStops[i];
          const sB = validStops[i + 1];
          return {
            lat: sA.lat + (sB.lat - sA.lat) * frac,
            lng: sA.lng + (sB.lng - sA.lng) * frac,
            speedKmh:
              typeof velocityKmh === "number"
                ? Math.max(24, Math.round(velocityKmh))
                : role === "inbound"
                  ? 66
                  : 74,
            headingDeg: computeBearingDeg(sA.lat, sA.lng, sB.lat, sB.lng),
            currentStationCode: frac < 0.5 ? sA.code : sB.code,
            currentStationName: frac < 0.5 ? sA.name : sB.name,
            crossingSection: `${sA.name} → ${sB.name}`,
            isSimulated: true,
            lastUpdated: nowIso,
          };
        }
      }
    }

    // Timetable times missing on stops: hold steadily on deterministic non-looping segment
    const seed = deterministicSeed(trainNo);
    const segIdx = Math.min(
      validStops.length - 2,
      Math.max(0, Math.floor(seed * (validStops.length - 1))),
    );
    const sA = validStops[segIdx];
    const sB = validStops[segIdx + 1];
    const frac = role === "inbound" ? 0.65 : 0.35;
    return {
      lat: sA.lat + (sB.lat - sA.lat) * frac,
      lng: sA.lng + (sB.lng - sA.lng) * frac,
      speedKmh:
        typeof velocityKmh === "number"
          ? Math.max(24, Math.round(velocityKmh))
          : role === "inbound"
            ? 66
            : 72,
      headingDeg: computeBearingDeg(sA.lat, sA.lng, sB.lat, sB.lng),
      currentStationCode: frac < 0.5 ? sA.code : sB.code,
      currentStationName: frac < 0.5 ? sA.name : sB.name,
      crossingSection: `${sA.name} → ${sB.name}`,
      isSimulated: true,
      lastUpdated: nowIso,
    };
  }

  // 3. Minimal fallback when a custom train has no route stops yet:
  // If connecting train has already passed scheduled departure, estimate progress along outbound corridor
  // using realistic suburban terminal ramp-up (~46 km/h avg after initial departure clearance).
  const schedMins = parseMinutesOfDay(scheduledTime);
  if (role === "connecting" && schedMins !== null) {
    const nowIst = getCurrentIstMinutes(nowMs);
    const effectiveDelay = typeof delayMins === "number" && delayMins > 0 ? delayMins : 7;
    let elapsed = nowIst - (schedMins + effectiveDelay);
    if (elapsed < -720) elapsed += 1440;
    if (elapsed > 0 && elapsed < 240) {
      // Realistic ~65 km/h mainline progression (~0.58 deg lat/hr) after initial departure
      // Coastal segment (0..0.14 deg) tracks east to Ennore (80.315), then bends NW through APB (80.23) -> PON (80.195)
      const distDeg = Math.min(0.55, (elapsed / 60) * 0.58);
      const lat = fallbackCoords[0] + distDeg;
      const lng =
        distDeg <= 0.14
          ? fallbackCoords[1] + distDeg * 0.31
          : fallbackCoords[1] + 0.043 - (distDeg - 0.14) * 0.85;
      return {
        lat,
        lng,
        speedKmh: typeof velocityKmh === "number" ? Math.round(velocityKmh) : 65,
        headingDeg: computeBearingDeg(fallbackCoords[0], fallbackCoords[1], lat, lng),
        currentStationCode: `${fallbackStationCode}+`,
        currentStationName: `${fallbackStationName}`,
        crossingSection: `${fallbackStationCode} → Corridor`,
        isSimulated: true,
        lastUpdated: nowIso,
      };
    }
  }

  return {
    lat: fallbackCoords[0],
    lng: fallbackCoords[1],
    speedKmh: typeof velocityKmh === "number" ? Math.round(velocityKmh) : 0,
    headingDeg: 0,
    currentStationCode: fallbackStationCode,
    currentStationName: fallbackStationName,
    crossingSection: `At ${fallbackStationCode}`,
    isSimulated: true,
    lastUpdated: nowIso,
  };
}

export const resolveExactLiveSection = resolveTrainLiveState;
export const getTrainRouteAndPosition = resolveTrainLiveState;
export const resolveLiveTrainPosition = resolveTrainLiveState;

export function snapToPolyline(
  point: { lat: number; lng: number },
  segments: RailSegment[],
  maxSnapKm = 18.0,
): { lat: number; lng: number; headingDeg?: number; snapped: boolean } {
  const { lat, lng } = point;
  if (!segments || segments.length === 0) {
    return { lat, lng, snapped: false };
  }
  let bestDistKm = Infinity;
  let bestLat = lat;
  let bestLng = lng;
  let bestHeading: number | undefined;

  for (const seg of segments) {
    const pts = seg.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [aLat, aLng] = pts[i];
      const [bLat, bLng] = pts[i + 1];
      const dx = bLng - aLng;
      const dy = bLat - aLat;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-12) continue;
      const t = Math.max(0, Math.min(1, ((lng - aLng) * dx + (lat - aLat) * dy) / lenSq));
      const projLat = aLat + t * dy;
      const projLng = aLng + t * dx;
      const dKm = haversineKm(lat, lng, projLat, projLng);
      if (dKm < bestDistKm) {
        bestDistKm = dKm;
        bestLat = projLat;
        bestLng = projLng;
        bestHeading = computeBearingDeg(aLat, aLng, bLat, bLng);
      }
    }
  }

  if (bestDistKm <= maxSnapKm) {
    return { lat: bestLat, lng: bestLng, headingDeg: bestHeading, snapped: true };
  }
  return { lat, lng, snapped: false };
}

export function snapPointToRail(
  lat: number,
  lng: number,
  segments: RailSegment[],
  maxSnapKm = 18.0,
): { lat: number; lng: number; headingDeg?: number; snapped: boolean } {
  return snapToPolyline({ lat, lng }, segments, maxSnapKm);
}

/**
 * Fetches real OSM railway track geometry near (lat, lng) via Overpass API,
 * cached on a 0.1-degree (~11 km) grid so markers snap cleanly onto actual railway lines.
 */
export async function fetchRailSegmentsNear(
  lat: number,
  lng: number,
): Promise<RailSegment[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const cached = railCache.get(key);
  if (cached) return cached;

  const pending = inFlightRail.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<RailSegment[]> => {
    const query = `[out:json][timeout:6];way["railway"="rail"][!"service"](around:16000,${lat.toFixed(4)},${lng.toFixed(4)});out geom;`;
    const endpoints = [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
    ];
    for (const endpoint of endpoints) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          body: `data=${encodeURIComponent(query)}`,
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          signal: controller.signal,
        });
        if (!res.ok) continue;
        const json = (await res.json()) as {
          elements?: Array<{ geometry?: Array<{ lat: number; lon: number }> }>;
        };
        const segments: RailSegment[] = (json.elements ?? [])
          .map((el) => ({
            points: (el.geometry ?? [])
              .filter((g) => Number.isFinite(g.lat) && Number.isFinite(g.lon))
              .map((g) => [g.lat, g.lon] as [number, number]),
          }))
          .filter((s) => s.points.length >= 2);
        if (segments.length > 0) {
          railCache.set(key, segments);
          return segments;
        }
      } catch {
        // try mirror
      } finally {
        window.clearTimeout(timer);
      }
    }
    inFlightRail.delete(key);
    return [];
  })();

  inFlightRail.set(key, promise);
  return promise;
}

/**
 * Reverse-geocodes exact nearest English locality/suburb/town at (lat, lng) on a 2-decimal (~1.1 km) grid.
 * Forces accept-language=en and strips non-Latin script so chips never mix regional scripts.
 */
export async function fetchNearestLocality(
  lat: number,
  lng: number,
): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const rLat = Math.round(lat * 100) / 100;
  const rLng = Math.round(lng * 100) / 100;
  const key = `${rLat.toFixed(2)},${rLng.toFixed(2)}`;
  const cached = localityCache.get(key);
  if (cached) return cached;

  const pending = inFlightLocality.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<string | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${rLat}&lon=${rLng}&zoom=14&addressdetails=1&accept-language=en`;
      const res = await fetch(url, {
        headers: { "Accept-Language": "en" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        name?: string;
        address?: {
          suburb?: string;
          town?: string;
          city_district?: string;
          village?: string;
          city?: string;
        };
      };
      const addr = json.address ?? {};
      const candidates = [
        addr.suburb,
        addr.town,
        addr.village,
        addr.city_district,
        addr.city,
        json.name,
      ];
      // Ensure strictly Latin/ASCII-safe English name (never raw Tamil/Hindi script)
      const label =
        candidates.find(
          (c): c is string =>
            typeof c === "string" && c.trim().length > 0 && /^[\x20-\x7E\u00C0-\u024F]+$/.test(c.trim()),
        )?.trim() ?? null;
      if (label) {
        localityCache.set(key, label);
      }
      return label;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
      inFlightLocality.delete(key);
    }
  })();

  inFlightLocality.set(key, promise);
  return promise;
}

export function resolveNearestSectionCode(
  lat: number,
  lng: number,
  stations: Array<{ stationCode: string; stationName: string; lat?: number | null; lon?: number | null }>,
  headingDeg: number,
): string | null {
  const withCoords = stations.filter(
    (s): s is { stationCode: string; stationName: string; lat: number; lon: number } =>
      typeof s.lat === "number" && typeof s.lon === "number",
  );
  if (withCoords.length < 2) return null;

  const sorted = [...withCoords].sort(
    (a, b) => haversineKm(lat, lng, a.lat, a.lon) - haversineKm(lat, lng, b.lat, b.lon),
  );
  const nearest = sorted[0];
  const distNearest = haversineKm(lat, lng, nearest.lat, nearest.lon);
  if (distNearest > 20) return null;

  // Pick a second nearby station on the same local corridor (< 40 km apart, never MAS -> BRC)
  const localCandidates = sorted.slice(1, 5).filter((s) => haversineKm(nearest.lat, nearest.lon, s.lat, s.lon) <= 45);
  if (localCandidates.length === 0) return null;

  const second = localCandidates.find((s) => {
    const b = computeBearingDeg(nearest.lat, nearest.lon, s.lat, s.lon);
    const diff = Math.abs(((b - headingDeg + 540) % 360) - 180);
    return diff < 100;
  }) ?? localCandidates[0];

  return `${nearest.stationCode} → ${second.stationCode}`;
}

export function classifyVisibility(meters: number): HyperLocalWeather["conditionLabel"] {
  if (meters < 500) return "Dense Fog";
  if (meters < 1500) return "Moderate Fog";
  if (meters < 3000) return "Haze";
  return "Clear";
}

export function formatVisibilityLabel(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/**
 * Fetches hyper-local weather for exact (lat, lng) rounded to 2 decimal places (~1.1 km grid)
 * with 7-minute caching and in-flight deduplication.
 */
export async function fetchHyperLocalWeather(
  lat: number,
  lng: number,
): Promise<HyperLocalWeather | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const rLat = Math.round(lat * 100) / 100;
  const rLng = Math.round(lng * 100) / 100;
  const key = `${rLat.toFixed(2)},${rLng.toFixed(2)}`;

  const now = Date.now();
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const pending = inFlightWeather.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<HyperLocalWeather | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLng}&current=temperature_2m,relative_humidity_2m,visibility,wind_speed_10m&timezone=Asia%2FKolkata`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        current?: {
          visibility?: number;
          temperature_2m?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
        };
      };
      const cur = json.current ?? {};
      const vis =
        typeof cur.visibility === "number" && Number.isFinite(cur.visibility)
          ? cur.visibility
          : 2500;
      const weather: HyperLocalWeather = {
        coordKey: key,
        visibilityMeters: vis,
        conditionLabel: classifyVisibility(vis),
        temperatureC: typeof cur.temperature_2m === "number" ? cur.temperature_2m : null,
        humidityPct: typeof cur.relative_humidity_2m === "number" ? cur.relative_humidity_2m : null,
        windKmh: typeof cur.wind_speed_10m === "number" ? cur.wind_speed_10m : null,
        fetchedAt: Date.now(),
      };
      weatherCache.set(key, {
        data: weather,
        expiresAt: Date.now() + WEATHER_TTL_MS,
      });
      return weather;
    } catch {
      if (cached) {
        return { ...cached.data, isStale: true };
      }
      return null;
    } finally {
      window.clearTimeout(timer);
      inFlightWeather.delete(key);
    }
  })();

  inFlightWeather.set(key, promise);
  return promise;
}

