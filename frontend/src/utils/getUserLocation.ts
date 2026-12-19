export interface UserLocationResult {
  lat: number;
  lon: number;
  speedKmh: number | null;
  accuracyMeters: number | null;
  timestamp: number;
}

/**
 * Safely wraps `navigator.geolocation.getCurrentPosition`, returning `null`
 * whenever geolocation is unavailable, denied, or times out.
 */
export function getUserLocation(timeoutMs = 5000): Promise<UserLocationResult | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: UserLocationResult | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const timer = globalThis.setTimeout(() => finish(null), timeoutMs + 250);

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          globalThis.clearTimeout(timer);
          const rawSpeed = position.coords.speed;
          const speedKmh =
            typeof rawSpeed === "number" && Number.isFinite(rawSpeed) && rawSpeed >= 0
              ? Math.round(rawSpeed * 3.6)
              : null;
          finish({
            lat: position.coords.latitude,
            lon: position.coords.longitude,
            speedKmh,
            accuracyMeters:
              typeof position.coords.accuracy === "number" && Number.isFinite(position.coords.accuracy)
                ? Math.round(position.coords.accuracy)
                : null,
            timestamp: position.timestamp || Date.now(),
          });
        },
        () => {
          globalThis.clearTimeout(timer);
          finish(null);
        },
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: 60_000,
        },
      );
    } catch {
      globalThis.clearTimeout(timer);
      finish(null);
    }
  });
}
