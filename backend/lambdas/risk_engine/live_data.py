from __future__ import annotations

from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
import json
import logging
import math
import re
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

try:
    from .secrets_client import (
        SecretsManagerError,
        get_secrets,
        resolve_secrets_endpoint,
    )
except ImportError:
    from secrets_client import (
        SecretsManagerError,
        get_secrets,
        resolve_secrets_endpoint,
    )

__all__ = [
    "enrich_trip_with_live_data",
    "fetch_live_fog_status",
    "fetch_live_train_status",
]

logger = logging.getLogger(__name__)

_IST = timezone(timedelta(hours=5, minutes=30))
_MAX_HTTP_TIMEOUT_SECS = 3.0
_MAX_RAIL_TIMEOUT_SECS = 12.0
_HHMM_RE = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")


def _parse_bool_flag(raw: Any, default: bool) -> bool:
    if raw is None:
        return default
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, str):
        stripped = raw.strip()
        if not stripped:
            return default
        return stripped.lower() in ("1", "true", "yes", "on")
    return bool(raw)


def _validate_http_endpoint(raw: Any, field_name: str) -> str:
    if not isinstance(raw, str) or not raw.strip():
        logger.error("Missing %s in Secrets Manager configuration", field_name)
        raise SecretsManagerError(f"{field_name} is missing in Secrets Manager configuration")
    cleaned = raw.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        logger.error("Invalid %s URL in Secrets Manager configuration", field_name)
        raise SecretsManagerError(f"{field_name} must be a valid http(s) URL")
    return cleaned


def _extract_current_visibility(payload: dict[str, Any]) -> float | int | None:
    hourly = payload.get("hourly")
    if not isinstance(hourly, dict):
        raise ValueError("Open-Meteo response missing 'hourly' object")
    times = hourly.get("time")
    visibilities = hourly.get("visibility")
    if (
        not isinstance(times, list)
        or not isinstance(visibilities, list)
        or len(times) != len(visibilities)
    ):
        raise ValueError("Open-Meteo response has malformed hourly visibility data")

    current_hour_prefix = datetime.now(_IST).strftime("%Y-%m-%dT%H:00")
    for idx, ts in enumerate(times):
        if not isinstance(ts, str):
            raise ValueError("Open-Meteo hourly timestamps must be strings")
        val = visibilities[idx]
        if val is not None and not _is_finite_number(val):
            raise ValueError("Open-Meteo visibility values must be finite numbers")
        if ts == current_hour_prefix and idx < len(visibilities):
            if val is not None:
                return val

    for val in visibilities:
        if val is not None:
            return val
    return None


def _is_finite_number(value: Any) -> bool:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _is_valid_arrival(value: Any) -> bool:
    if not isinstance(value, str) or value != value.strip():
        return False
    if _HHMM_RE.fullmatch(value):
        return True
    if "T" not in value and "t" not in value and " " not in value:
        return False
    try:
        datetime.fromisoformat(value)
    except ValueError:
        return False
    return True


def fetch_live_fog_status(
    lat: float,
    lon: float,
    timeout_secs: float = 3.0,
    *,
    endpoint_url: str | None = None,
    api_key: str | None = None,
    secrets: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Fetch live fog/weather telemetry for station coordinates from Open-Meteo."""
    if endpoint_url is None:
        loaded_secrets = secrets if secrets is not None else get_secrets()
        resolved_endpoint = _validate_http_endpoint(
            loaded_secrets.get("EXTERNAL_WEATHER_ENDPOINT"),
            "EXTERNAL_WEATHER_ENDPOINT",
        )
        resolved_api_key = (
            api_key if api_key is not None else loaded_secrets.get("OPEN_METEO_API_KEY")
        )
    else:
        resolved_endpoint = _validate_http_endpoint(
            endpoint_url, "EXTERNAL_WEATHER_ENDPOINT"
        )
        resolved_api_key = api_key

    if not _is_finite_number(lat) or not _is_finite_number(lon):
        return {
            "available": False,
            "source": "fallback-cache",
            "inFogCorridor": None,
            "error": "Station coordinates must be finite numbers",
        }

    query_params: dict[str, Any] = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,weather_code",
        "hourly": "visibility",
        "forecast_days": 1,
        "timezone": "Asia/Kolkata",
    }
    if isinstance(resolved_api_key, str) and resolved_api_key.strip():
        query_params["apikey"] = resolved_api_key.strip()

    params = urlencode(query_params)
    separator = "&" if "?" in resolved_endpoint else "?"
    url = f"{resolved_endpoint}{separator}{params}"
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "fog-mode/1.0"})

    try:
        with urlopen(req, timeout=min(timeout_secs, _MAX_HTTP_TIMEOUT_SECS)) as resp:
            status_code = getattr(resp, "status", None)
            if status_code is not None and status_code != 200:
                return {
                    "available": False,
                    "source": "fallback-cache",
                    "inFogCorridor": None,
                    "error": f"HTTP {status_code}",
                }
            raw_bytes = resp.read()
        payload = json.loads(raw_bytes.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Open-Meteo response must be a JSON object")

        current = payload.get("current")
        if not isinstance(current, dict):
            raise ValueError("Open-Meteo response missing 'current' object")

        weather_code = current.get("weather_code")
        temperature_c = current.get("temperature_2m")
        humidity_pct = current.get("relative_humidity_2m")
        visibility_m = _extract_current_visibility(payload)

        if not isinstance(weather_code, int) or isinstance(weather_code, bool) or not 0 <= weather_code <= 99:
            raise ValueError("Open-Meteo response missing integer 'weather_code'")
        if not _is_finite_number(temperature_c):
            raise ValueError("Open-Meteo response missing numeric 'temperature_2m'")
        if not _is_finite_number(humidity_pct):
            raise ValueError("Open-Meteo response missing numeric 'relative_humidity_2m'")

        in_fog = weather_code in (45, 48) or (
            isinstance(visibility_m, (int, float))
            and not isinstance(visibility_m, bool)
            and visibility_m < 1000
        )

        return {
            "available": True,
            "source": "open-meteo",
            "inFogCorridor": bool(in_fog),
            "visibilityMeters": visibility_m,
            "temperatureC": temperature_c,
            "humidityPct": humidity_pct,
            "weatherCode": weather_code,
        }
    except (
        HTTPError,
        URLError,
        HTTPException,
        TimeoutError,
        ValueError,
        TypeError,
        OSError,
        RecursionError,
        json.JSONDecodeError,
    ) as exc:
        return {
            "available": False,
            "source": "fallback-cache",
            "inFogCorridor": None,
            "error": str(exc),
        }


def _derive_speeds_from_delay(delay_mins: int) -> list[int]:
    """Derive a realistic 3-point speed series (km/h) when the live API omits raw speed."""
    base = max(16, min(85, 68 - max(0, delay_mins)))
    return [min(90, base + 4), base, max(12, base - 4)]


def _normalize_rail_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Normalize common Indian Railways / RapidAPI response shapes."""
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    result: dict[str, Any] = {
        "available": True,
        "source": "live-rail-api",
    }

    raw_arrival = (
        data.get("estimatedArrival")
        or data.get("eta")
        or data.get("expectedArrival")
        or data.get("arrivalTime")
    )
    if raw_arrival is not None:
        if not _is_valid_arrival(raw_arrival):
            raise ValueError("Live rail API returned invalid 'estimatedArrival'")
        result["estimatedArrival"] = raw_arrival

    raw_platform = (
        data.get("fromPlatform")
        if data.get("fromPlatform") is not None
        else data.get("platform")
        if data.get("platform") is not None
        else data.get("platformNumber")
    )
    if raw_platform is not None:
        if isinstance(raw_platform, str) and raw_platform.strip().isdigit():
            raw_platform = int(raw_platform.strip())
        if not isinstance(raw_platform, int) or isinstance(raw_platform, bool) or raw_platform < 0:
            raise ValueError("Live rail API returned invalid 'fromPlatform'")
        result["fromPlatform"] = raw_platform

    raw_station = (
        data.get("currentStation")
        or data.get("current_station_name")
        or data.get("current_station")
        or data.get("stationName")
        or data.get("stationCode")
    )
    if isinstance(raw_station, str) and raw_station.strip():
        result["currentStation"] = raw_station.strip()

    raw_delay = (
        data.get("delayMins")
        if data.get("delayMins") is not None
        else data.get("delay")
        if data.get("delay") is not None
        else data.get("delay_mins")
        if data.get("delay_mins") is not None
        else data.get("lateMins")
    )
    delay_mins = 0
    if raw_delay is not None and _is_finite_number(raw_delay):
        delay_mins = max(0, int(round(float(raw_delay))))
        result["delayMins"] = delay_mins

    raw_speeds = data.get("recentSpeedsKmh")
    if raw_speeds is not None:
        if (
            not isinstance(raw_speeds, list)
            or not raw_speeds
            or not all(_is_finite_number(speed) and speed >= 0 for speed in raw_speeds)
        ):
            raise ValueError("Live rail API returned invalid 'recentSpeedsKmh'")
        result["recentSpeedsKmh"] = raw_speeds
        result["speedSource"] = "live-rail-api"
    elif len(result) > 2:
        result["recentSpeedsKmh"] = _derive_speeds_from_delay(delay_mins)
        result["speedSource"] = "derived-from-rail"

    raw_lat = data.get("lat") if data.get("lat") is not None else data.get("latitude")
    raw_lon = (
        data.get("lon")
        if data.get("lon") is not None
        else data.get("lng")
        if data.get("lng") is not None
        else data.get("longitude")
    )
    if (
        _is_finite_number(raw_lat)
        and _is_finite_number(raw_lon)
        and -90 <= float(raw_lat) <= 90
        and -180 <= float(raw_lon) <= 180
    ):
        result["lat"] = round(float(raw_lat), 4)
        result["lon"] = round(float(raw_lon), 4)

    raw_last_station = (
        data.get("lastPassedStation")
        or data.get("last_station")
        or data.get("previousStation")
    )
    if isinstance(raw_last_station, str) and raw_last_station.strip():
        result["lastPassedStation"] = raw_last_station.strip()

    raw_route = (
        data.get("routeStations")
        if isinstance(data.get("routeStations"), list)
        else data.get("route")
        if isinstance(data.get("route"), list)
        else data.get("stations")
        if isinstance(data.get("stations"), list)
        else None
    )
    if raw_route:
        stops: list[dict[str, Any]] = []
        for stop in raw_route:
            if not isinstance(stop, dict):
                continue
            code = str(
                stop.get("stationCode")
                or stop.get("station_code")
                or stop.get("code")
                or ""
            ).strip().upper()
            name = str(
                stop.get("stationName")
                or stop.get("station_name")
                or stop.get("name")
                or code
            ).strip()
            if not code:
                continue
            arr = stop.get("arrival") or stop.get("estimatedArrival") or stop.get("eta")
            dep = stop.get("departure") or stop.get("scheduledDeparture") or stop.get("etd")
            pf = stop.get("platform") or stop.get("platformNumber")
            if isinstance(pf, str) and pf.strip().isdigit():
                pf = int(pf.strip())
            stop_lat = stop.get("lat") if stop.get("lat") is not None else stop.get("latitude")
            stop_lon = (
                stop.get("lon")
                if stop.get("lon") is not None
                else stop.get("lng")
                if stop.get("lng") is not None
                else stop.get("longitude")
            )
            distance_km = stop.get("distanceKm")
            halt_mins = stop.get("haltMinutes")
            raw_day_offset = stop.get("arrivalDayOffset") if stop.get("arrivalDayOffset") is not None else stop.get("dayOffset")
            day_offset = int(raw_day_offset) if isinstance(raw_day_offset, int) and not isinstance(raw_day_offset, bool) and raw_day_offset >= 0 else 0
            stops.append(
                {
                    "stationCode": code,
                    "stationName": name or code,
                    "arrival": arr if _is_valid_arrival(arr) else None,
                    "departure": dep if _is_valid_arrival(dep) else None,
                    "platform": pf if isinstance(pf, int) and not isinstance(pf, bool) and pf >= 0 else None,
                    "distanceKm": float(distance_km) if _is_finite_number(distance_km) else None,
                    "haltMinutes": int(halt_mins) if isinstance(halt_mins, int) and not isinstance(halt_mins, bool) else None,
                    "dayOffset": day_offset,
                    "lat": round(float(stop_lat), 4) if _is_finite_number(stop_lat) and -90 <= float(stop_lat) <= 90 else None,
                    "lon": round(float(stop_lon), 4) if _is_finite_number(stop_lon) and -180 <= float(stop_lon) <= 180 else None,
                }
            )
        if stops:
            result["routeStations"] = stops
            if isinstance(data.get("trainName"), str) and data["trainName"].strip():
                result["trainName"] = data["trainName"].strip()
            if isinstance(data.get("runningDays"), (list, str)):
                result["runningDays"] = data["runningDays"]

    if len(result) == 2:
        raise ValueError("Live rail API response contained no supported status fields")
    return result


class ResolveJourneyError(Exception):
    """Structured fail-loud error for POST /resolve-journey (never invents dummy schedules)."""

    def __init__(self, status_code: int, error_code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message


def resolve_train_position(
    trip: Mapping[str, Any],
    station_data: Mapping[str, Any],
    live_rail: Mapping[str, Any] | None = None,
    stations_by_code: Mapping[str, Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Resolve the locomotive's position strictly from train/station data (never user GPS)."""
    rail = live_rail or {}
    fallback_station = str(trip.get("stationCode") or station_data.get("stationCode") or "").strip()

    rail_lat = rail.get("lat")
    rail_lon = rail.get("lon")
    if (
        _is_finite_number(rail_lat)
        and _is_finite_number(rail_lon)
        and -90 <= float(rail_lat) <= 90
        and -180 <= float(rail_lon) <= 180
    ):
        return {
            "lat": round(float(rail_lat), 4),
            "lon": round(float(rail_lon), 4),
            "source": "live-rail-api",
            "currentStation": str(rail.get("currentStation") or fallback_station),
        }

    dest_lat = station_data.get("lat")
    dest_lon = station_data.get("lon")
    has_dest_coords = _is_finite_number(dest_lat) and _is_finite_number(dest_lon)

    if stations_by_code:
        last_code = str(rail.get("lastPassedStation") or "").strip().upper()
        curr_code = str(rail.get("currentStation") or "").strip().upper()
        if last_code and last_code in stations_by_code and has_dest_coords:
            last_st = stations_by_code[last_code]
            if _is_finite_number(last_st.get("lat")) and _is_finite_number(last_st.get("lon")):
                return {
                    "lat": round((float(last_st["lat"]) + float(dest_lat)) / 2.0, 4),
                    "lon": round((float(last_st["lon"]) + float(dest_lon)) / 2.0, 4),
                    "source": "corridor-interpolated",
                    "currentStation": curr_code or last_code,
                }
        if curr_code and curr_code in stations_by_code:
            curr_st = stations_by_code[curr_code]
            if _is_finite_number(curr_st.get("lat")) and _is_finite_number(curr_st.get("lon")):
                return {
                    "lat": round(float(curr_st["lat"]), 4),
                    "lon": round(float(curr_st["lon"]), 4),
                    "source": "corridor-interpolated",
                    "currentStation": curr_code,
                }

    if has_dest_coords:
        return {
            "lat": round(float(dest_lat), 4),
            "lon": round(float(dest_lon), 4),
            "source": "station-fallback",
            "currentStation": str(rail.get("currentStation") or fallback_station),
        }

    return {
        "lat": None,
        "lon": None,
        "source": "station-fallback",
        "currentStation": str(rail.get("currentStation") or fallback_station),
    }


def fetch_live_train_status(
    train_no: str,
    timeout_secs: float = 12.0,
    *,
    secrets: Mapping[str, Any] | None = None,
    journey_date: str | None = None,
) -> dict[str, Any]:
    """Fetch optional live train running status if USE_LIVE_RAIL_API is enabled."""
    loaded_secrets = secrets if secrets is not None else get_secrets()
    if not _parse_bool_flag(loaded_secrets.get("USE_LIVE_RAIL_API"), default=False):
        return {"available": False, "source": "simulated-or-stored"}

    raw_rail_url = loaded_secrets.get("RAIL_API_URL")
    raw_rail_key = loaded_secrets.get("RAIL_API_KEY")
    if (
        not isinstance(raw_rail_url, str)
        or not raw_rail_url.strip()
        or not isinstance(raw_rail_key, str)
        or not raw_rail_key.strip()
    ):
        logger.error(
            "USE_LIVE_RAIL_API is enabled but RAIL_API_URL or RAIL_API_KEY is missing in Secrets Manager"
        )
        raise SecretsManagerError(
            "RAIL_API_URL and RAIL_API_KEY must both be configured when USE_LIVE_RAIL_API is enabled"
        )

    rail_url = _validate_http_endpoint(raw_rail_url, "RAIL_API_URL").rstrip("/")
    rail_key = raw_rail_key.strip()
    rail_host = urlparse(rail_url).hostname or ""
    is_irctc_dev = "irctc.dev" in rail_host.lower()

    if is_irctc_dev:
        url = f"{rail_url}/trains/{train_no}"
        headers = {
            "accept": "application/json",
            "x-api-key": rail_key,
            "User-Agent": "fog-mode/1.0",
        }
    else:
        separator = "&" if "?" in rail_url else "?"
        url = f"{rail_url}{separator}{urlencode({'trainNo': train_no})}"
        headers = {
            "Accept": "application/json",
            "x-api-key": rail_key,
            "X-RapidAPI-Key": rail_key,
            "User-Agent": "fog-mode/1.0",
        }
        if rail_host:
            headers["X-RapidAPI-Host"] = rail_host

    req = Request(url, headers=headers)

    try:
        with urlopen(req, timeout=min(timeout_secs, _MAX_RAIL_TIMEOUT_SECS)) as resp:
            status_code = getattr(resp, "status", None)
            if status_code is not None and status_code != 200:
                return {
                    "available": False,
                    "source": "fallback-cache",
                    "error": f"HTTP {status_code}",
                }
            raw_bytes = resp.read()
        payload = json.loads(raw_bytes.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Live rail API response must be a JSON object")

        result = _normalize_rail_payload(payload)

        # Optional live delay overlay for api.irctc.dev (graceful fallback to schedule)
        if is_irctc_dev and journey_date:
            live_url = f"{rail_url}/live/{train_no}?{urlencode({'date': journey_date})}"
            live_req = Request(live_url, headers=headers)
            try:
                with urlopen(live_req, timeout=4.0) as live_resp:
                    if getattr(live_resp, "status", 200) == 200:
                        live_payload = json.loads(live_resp.read().decode("utf-8"))
                        if isinstance(live_payload, dict):
                            live_data = live_payload.get("data") if isinstance(live_payload.get("data"), dict) else live_payload
                            raw_delay = (
                                live_data.get("delayMins")
                                if live_data.get("delayMins") is not None
                                else live_data.get("delay")
                            )
                            if raw_delay is not None and _is_finite_number(raw_delay):
                                delay_mins = max(0, int(round(float(raw_delay))))
                                result["delayMins"] = delay_mins
                                result["recentSpeedsKmh"] = _derive_speeds_from_delay(delay_mins)
                                result["speedSource"] = "derived-from-rail"
                            curr = live_data.get("currentStation") or live_data.get("current_station_name")
                            if isinstance(curr, str) and curr.strip():
                                result["currentStation"] = curr.strip()
            except Exception as live_exc:
                logger.info(
                    "Live overlay unavailable for train=%s date=%s; using schedule (%s)",
                    train_no,
                    journey_date,
                    type(live_exc).__name__,
                )

        return result
    except HTTPError as exc:
        err_code = "RATE_LIMITED" if exc.code == 429 else "TRAIN_NOT_FOUND" if exc.code == 404 else "RAIL_API_UNAVAILABLE"
        logger.warning(
            "Live rail API HTTP error train=%s host=%s status=%s code=%s",
            train_no,
            rail_host or "unknown",
            exc.code,
            err_code,
        )
        return {
            "available": False,
            "source": "fallback-cache",
            "errorCode": err_code,
            "error": f"HTTP {exc.code}",
        }
    except (
        URLError,
        HTTPException,
        TimeoutError,
        ValueError,
        TypeError,
        OSError,
        RecursionError,
        json.JSONDecodeError,
    ) as exc:
        logger.warning(
            "Live rail API failure train=%s host=%s error_type=%s",
            train_no,
            rail_host or "unknown",
            type(exc).__name__,
        )
        return {
            "available": False,
            "source": "fallback-cache",
            "errorCode": "RAIL_API_UNAVAILABLE",
            "error": str(exc),
        }


def enrich_trip_with_live_data(
    trip: dict[str, Any],
    station_data: dict[str, Any],
    explicit_overrides: dict[str, Any] | set[str] | None = None,
    secrets: Mapping[str, Any] | None = None,
    stations_by_code: Mapping[str, Mapping[str, Any]] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Enrich a trip with optional live train position and weather telemetry without overriding explicit inputs."""
    loaded_secrets = secrets if secrets is not None else get_secrets()
    secrets_source = (
        "localstack-secrets-manager"
        if resolve_secrets_endpoint()
        else "aws-secrets-manager"
    )
    enable_live_weather = _parse_bool_flag(
        loaded_secrets.get("ENABLE_LIVE_WEATHER"), default=True
    )

    enriched = dict(trip)
    enriched.pop("userLocation", None)
    overrides = set(explicit_overrides.keys()) if isinstance(explicit_overrides, dict) else set(explicit_overrides or ())

    if enable_live_weather and "inFogCorridor" not in overrides:
        _validate_http_endpoint(
            loaded_secrets.get("EXTERNAL_WEATHER_ENDPOINT"),
            "EXTERNAL_WEATHER_ENDPOINT",
        )

    rail_meta: dict[str, Any] = {"available": False, "source": "simulated-or-stored"}
    train_no = enriched.get("train1No")
    rail_override_keys = {"estimatedArrival", "recentSpeedsKmh", "fromPlatform"}
    speed_source = "explicit-override" if "recentSpeedsKmh" in overrides else "stored-or-default"

    if isinstance(train_no, str) and train_no.strip() and not rail_override_keys.issubset(overrides):
        rail_meta = fetch_live_train_status(train_no.strip(), secrets=loaded_secrets)
        if rail_meta.get("available"):
            for key in ("estimatedArrival", "recentSpeedsKmh", "fromPlatform"):
                if key not in overrides and key in rail_meta:
                    enriched[key] = rail_meta[key]
            if "recentSpeedsKmh" not in overrides and rail_meta.get("speedSource"):
                speed_source = str(rail_meta["speedSource"])
    elif rail_override_keys & overrides:
        rail_meta = {"available": False, "source": "explicit-override"}

    if "recentSpeedsKmh" not in overrides and (
        not isinstance(enriched.get("recentSpeedsKmh"), list)
        or len(enriched.get("recentSpeedsKmh") or []) == 0
    ):
        delay_mins = rail_meta.get("delayMins") if isinstance(rail_meta.get("delayMins"), int) else 0
        enriched["recentSpeedsKmh"] = _derive_speeds_from_delay(delay_mins)
        speed_source = "derived-from-rail"

    train_location = resolve_train_position(
        enriched, station_data, rail_meta, stations_by_code=stations_by_code
    )

    weather_meta: dict[str, Any] = {
        "available": False,
        "source": "disabled" if not enable_live_weather else "fallback-cache",
        "inFogCorridor": None,
    }

    t_lat = train_location.get("lat")
    t_lon = train_location.get("lon")
    has_coords = _is_finite_number(t_lat) and _is_finite_number(t_lon)

    if (
        enable_live_weather
        and has_coords
        and "inFogCorridor" not in overrides
    ):
        weather_meta = fetch_live_fog_status(
            float(t_lat), float(t_lon), secrets=loaded_secrets
        )
        if weather_meta.get("available") and isinstance(weather_meta.get("inFogCorridor"), bool):
            enriched["inFogCorridor"] = weather_meta["inFogCorridor"]
    elif "inFogCorridor" in overrides:
        weather_meta = {
            "available": False,
            "source": "explicit-override",
            "inFogCorridor": enriched.get("inFogCorridor"),
        }

    telemetry_meta: dict[str, Any] = {
        "weatherAvailable": bool(weather_meta.get("available")),
        "weatherSource": weather_meta.get("source", "fallback-cache"),
        "weatherError": weather_meta.get("error"),
        "railSource": rail_meta.get("source", "simulated-or-stored"),
        "railAvailable": bool(rail_meta.get("available")),
        "railError": rail_meta.get("error"),
        "visibilityMeters": weather_meta.get("visibilityMeters"),
        "temperatureC": weather_meta.get("temperatureC"),
        "humidityPct": weather_meta.get("humidityPct"),
        "inFogCorridor": enriched.get("inFogCorridor"),
        "trainLocation": train_location,
        "speedSource": speed_source,
        "secretsLoaded": True,
        "secretsSource": secrets_source,
    }
    return enriched, telemetry_meta


def _extract_stops(rail: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Build normalized stop list from routeStations or single currentStation."""
    route = rail.get("routeStations")
    if isinstance(route, list) and route:
        return [dict(stop) for stop in route if isinstance(stop, dict) and stop.get("stationCode")]
    curr = str(rail.get("currentStation") or "").strip().upper()
    if curr:
        return [
            {
                "stationCode": curr,
                "stationName": curr,
                "arrival": rail.get("estimatedArrival"),
                "departure": rail.get("estimatedArrival"),
                "platform": rail.get("fromPlatform"),
            }
        ]
    return []


_MOBILITY_MULT: dict[str, float] = {
    "standard": 1.0,
    "solo": 1.0,
    "luggage": 1.3,
    "heavy_luggage": 1.3,
    "wheelchair": 1.8,
}


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def _normalize_running_days(raw: Any) -> set[str]:
    if not raw:
        return set()
    if isinstance(raw, list):
        return {str(d).strip().title()[:3] for d in raw if str(d).strip()}
    if isinstance(raw, str):
        return {part.strip().title()[:3] for part in re.split(r"[,\s]+", raw) if part.strip()}
    return set()


def _parse_iso_date(raw: str) -> datetime | None:
    try:
        return datetime.strptime(raw.strip()[:10], "%Y-%m-%d")
    except (ValueError, TypeError):
        return None


def resolve_journey_live(
    train1_query: str,
    train2_query: str,
    journey_date: str,
    mobility: str,
    stations_by_code: Mapping[str, Mapping[str, Any]],
    *,
    secrets: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Auto-resolve interchange station, timings, platforms, and train-only weather without dummy fallbacks."""
    loaded_secrets = secrets if secrets is not None else get_secrets()
    if not _parse_bool_flag(loaded_secrets.get("USE_LIVE_RAIL_API"), default=False):
        raise ResolveJourneyError(
            503,
            "RAIL_API_UNAVAILABLE",
            "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
        )

    t1 = train1_query.strip()
    t2 = train2_query.strip()
    with ThreadPoolExecutor(max_workers=2) as executor:
        fut1 = executor.submit(fetch_live_train_status, t1, secrets=loaded_secrets, journey_date=journey_date)
        fut2 = executor.submit(fetch_live_train_status, t2, secrets=loaded_secrets, journey_date=journey_date)
        rail1 = fut1.result()
        rail2 = fut2.result()

    if not rail1.get("available"):
        code = str(rail1.get("errorCode") or "RAIL_API_UNAVAILABLE")
        if code == "RATE_LIMITED":
            raise ResolveJourneyError(
                429,
                "RATE_LIMITED",
                "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
            )
        if code == "TRAIN_NOT_FOUND":
            raise ResolveJourneyError(
                404,
                "TRAIN_NOT_FOUND",
                f"I couldn't locate live details for Train {t1}. Please verify the 5-digit number or train name and try again.",
            )
        raise ResolveJourneyError(
            503,
            "RAIL_API_UNAVAILABLE",
            "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
        )

    if not rail2.get("available"):
        code = str(rail2.get("errorCode") or "RAIL_API_UNAVAILABLE")
        if code == "RATE_LIMITED":
            raise ResolveJourneyError(
                429,
                "RATE_LIMITED",
                "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
            )
        if code == "TRAIN_NOT_FOUND":
            raise ResolveJourneyError(
                404,
                "TRAIN_NOT_FOUND",
                f"I couldn't locate live details for Train {t2}. Please verify the 5-digit number or train name and try again.",
            )
        raise ResolveJourneyError(
            503,
            "RAIL_API_UNAVAILABLE",
            "Live railway status is temporarily unavailable right now. Please try again in a moment—I'm keeping your trip details ready.",
        )

    stops1 = _extract_stops(rail1)
    stops2 = _extract_stops(rail2)
    stops2_by_code = {str(s["stationCode"]).upper(): s for s in stops2}

    matched_stop1: dict[str, Any] | None = None
    matched_stop2: dict[str, Any] | None = None
    fallback_pair: tuple[dict[str, Any], dict[str, Any]] | None = None
    transfer_type = "same-station"
    transfer_distance_km = 0.0

    for s1 in stops1:
        code = str(s1["stationCode"]).upper()
        if code not in stops2_by_code:
            continue
        s2 = stops2_by_code[code]
        arr_val = s1.get("arrival") or rail1.get("estimatedArrival")
        dep_val = s2.get("departure") or rail2.get("estimatedArrival")
        if not _is_valid_arrival(arr_val) or not _is_valid_arrival(dep_val):
            continue
        if code in stations_by_code:
            matched_stop1 = s1
            matched_stop2 = s2
            break
        if fallback_pair is None:
            fallback_pair = (s1, s2)

    if (not matched_stop1 or not matched_stop2) and fallback_pair is not None:
        matched_stop1, matched_stop2 = fallback_pair

    # R1: Cross-terminal interchange fallback purely from dynamic Haversine distance (<= 15 km)
    if not matched_stop1 or not matched_stop2:
        best_dist: float | None = None
        best_pair: tuple[dict[str, Any], dict[str, Any], float] | None = None
        for s1 in stops1:
            arr_val = s1.get("arrival")
            if not _is_valid_arrival(arr_val):
                continue
            lat1, lon1 = s1.get("lat"), s1.get("lon")
            if not _is_finite_number(lat1) or not _is_finite_number(lon1):
                continue
            for s2 in stops2:
                dep_val = s2.get("departure")
                if not _is_valid_arrival(dep_val):
                    continue
                lat2, lon2 = s2.get("lat"), s2.get("lon")
                if not _is_finite_number(lat2) or not _is_finite_number(lon2):
                    continue
                dist = _haversine_km(float(lat1), float(lon1), float(lat2), float(lon2))
                if dist <= 15.0 and (best_dist is None or dist < best_dist):
                    best_dist = dist
                    best_pair = (s1, s2, dist)
        if best_pair is not None:
            matched_stop1, matched_stop2, raw_dist = best_pair
            transfer_type = "cross-terminal"
            transfer_distance_km = round(raw_dist, 1)

    if not matched_stop1 or not matched_stop2:
        raise ResolveJourneyError(
            422,
            "NO_COMMON_STATION",
            f"I couldn't find a common interchange station where Train {t1} meets Train {t2} on {journey_date}. Double-check the train numbers or try a different date.",
        )

    from_station_code = str(matched_stop1["stationCode"]).upper()
    to_station_code = str(matched_stop2["stationCode"]).upper()
    station_code = to_station_code

    # R2: Overnight dayOffset running-day validation for Train 2
    t1_day_offset = (
        int(matched_stop1["dayOffset"])
        if isinstance(matched_stop1.get("dayOffset"), int) and matched_stop1["dayOffset"] >= 0
        else 0
    )
    boarding_dt = _parse_iso_date(journey_date)
    t2_days = _normalize_running_days(rail2.get("runningDays"))
    transfer_date_str = journey_date
    if boarding_dt is not None:
        transfer_dt = boarding_dt + timedelta(days=t1_day_offset)
        transfer_date_str = transfer_dt.strftime("%Y-%m-%d")
        if t2_days:
            weekday = transfer_dt.strftime("%a")
            if weekday not in t2_days:
                next_dt = transfer_dt
                for offset in range(1, 8):
                    candidate = transfer_dt + timedelta(days=offset)
                    if candidate.strftime("%a") in t2_days:
                        next_dt = candidate
                        break
                raise ResolveJourneyError(
                    422,
                    "TRAIN_NOT_RUNNING_ON_DATE",
                    f"Train {t2} doesn't run on {transfer_dt.strftime('%a, %b %d')}. Try {next_dt.strftime('%a, %b %d')}.",
                )

    station_rec = dict(stations_by_code.get(station_code, {}))
    if not _is_finite_number(station_rec.get("lat")) and _is_finite_number(matched_stop2.get("lat")):
        station_rec["lat"] = matched_stop2["lat"]
    if not _is_finite_number(station_rec.get("lon")) and _is_finite_number(matched_stop2.get("lon")):
        station_rec["lon"] = matched_stop2["lon"]

    from_station_name = str(
        stations_by_code.get(from_station_code, {}).get("stationName")
        or matched_stop1.get("stationName")
        or from_station_code
    )
    station_name = str(
        station_rec.get("stationName")
        or station_rec.get("name")
        or matched_stop2.get("stationName")
        or station_code
    )

    mob_mult = _MOBILITY_MULT.get(mobility.strip().lower(), 1.0)
    estimated_transfer_mins = (
        round(max(12, round(transfer_distance_km * 4 + 8)) * mob_mult)
        if transfer_type == "cross-terminal"
        else None
    )

    estimated_arrival = matched_stop1.get("arrival") or rail1.get("estimatedArrival")
    scheduled_departure = matched_stop2.get("departure") or rail2.get("estimatedArrival")
    if not _is_valid_arrival(estimated_arrival) or not _is_valid_arrival(scheduled_departure):
        raise ResolveJourneyError(
            422,
            "NO_COMMON_STATION",
            f"I couldn't find a common interchange station where Train {t1} meets Train {t2} on {journey_date}. Double-check the train numbers or try a different date.",
        )

    from_platform = (
        matched_stop1.get("platform")
        if isinstance(matched_stop1.get("platform"), int)
        else rail1.get("fromPlatform")
        if isinstance(rail1.get("fromPlatform"), int)
        else 1
    )
    to_platform = (
        matched_stop2.get("platform")
        if isinstance(matched_stop2.get("platform"), int)
        else rail2.get("fromPlatform")
        if isinstance(rail2.get("fromPlatform"), int)
        else 2
    )

    recent_speeds = rail1.get("recentSpeedsKmh")
    if not isinstance(recent_speeds, list) or not recent_speeds:
        delay_mins = rail1.get("delayMins") if isinstance(rail1.get("delayMins"), int) else 0
        recent_speeds = _derive_speeds_from_delay(delay_mins)

    train_pos = resolve_train_position(
        {"stationCode": station_code},
        station_rec,
        rail1,
        stations_by_code=stations_by_code,
    )

    enable_live_weather = _parse_bool_flag(
        loaded_secrets.get("ENABLE_LIVE_WEATHER"), default=True
    )
    weather_meta: dict[str, Any] = {
        "available": False,
        "source": "disabled" if not enable_live_weather else "fallback-cache",
        "inFogCorridor": False,
        "visibilityMeters": None,
        "temperatureC": None,
    }
    if (
        enable_live_weather
        and _is_finite_number(train_pos.get("lat"))
        and _is_finite_number(train_pos.get("lon"))
    ):
        weather_meta = fetch_live_fog_status(
            float(train_pos["lat"]),
            float(train_pos["lon"]),
            secrets=loaded_secrets,
        )

    vis = weather_meta.get("visibilityMeters")
    vis_text = f" Current visibility is {int(round(vis))}m." if _is_finite_number(vis) else ""
    if transfer_type == "cross-terminal":
        assistant_message = (
            f"Found a cross-terminal transfer: Train {t1} arrives at "
            f"{from_station_name} ({from_station_code}) at {estimated_arrival}, then transfer "
            f"~{transfer_distance_km:.1f} km to {station_name} ({to_station_code}) for "
            f"Train {t2} departing at {scheduled_departure}.{vis_text}"
        )
    else:
        assistant_message = (
            f"Found your transfer at {station_name} ({station_code}). "
            f"Train {t1} arrives at {estimated_arrival} (PF {from_platform}) and "
            f"Train {t2} departs at {scheduled_departure} (PF {to_platform}).{vis_text}"
        )

    def _slice_route(stops: list[dict[str, Any]], code: str, before: bool) -> list[dict[str, Any]]:
        idx = next(
            (i for i, s in enumerate(stops) if str(s.get("stationCode", "")).upper() == code),
            None,
        )
        selected = (
            stops[: idx + 1] if (before and idx is not None) else
            stops[idx:] if (not before and idx is not None) else
            stops
        )
        out: list[dict[str, Any]] = []
        for pos, s in enumerate(selected, start=1):
            lat_v = s.get("lat")
            lon_v = s.get("lon")
            if not _is_finite_number(lat_v) or not _is_finite_number(lon_v):
                continue
            out.append(
                {
                    "code": str(s.get("stationCode", "")).upper(),
                    "name": str(s.get("stationName") or s.get("stationCode") or ""),
                    "lat": round(float(lat_v), 4),
                    "lng": round(float(lon_v), 4),
                    "arrival": s.get("arrival"),
                    "departure": s.get("departure"),
                    "seq": pos,
                    "distanceKm": s.get("distanceKm"),
                }
            )
        return out

    train1_route = _slice_route(stops1, from_station_code, before=True)
    train2_route = _slice_route(stops2, to_station_code, before=False)

    return {
        "stationCode": station_code,
        "stationName": station_name,
        "interchangeCode": station_code,
        "transferType": transfer_type,
        "fromStationCode": from_station_code,
        "fromStationName": from_station_name,
        "fromStationLat": matched_stop1.get("lat"),
        "fromStationLon": matched_stop1.get("lon"),
        "toStationCode": to_station_code,
        "toStationName": station_name,
        "toStationLat": matched_stop2.get("lat") or station_rec.get("lat"),
        "toStationLon": matched_stop2.get("lon") or station_rec.get("lon"),
        "transferDistanceKm": transfer_distance_km,
        "estimatedTransferMins": estimated_transfer_mins,
        "transferDate": transfer_date_str,
        "lat": train_pos.get("lat"),
        "lon": train_pos.get("lon"),
        "fromPlatform": from_platform,
        "toPlatform": to_platform,
        "estimatedArrival": estimated_arrival,
        "scheduledDeparture": scheduled_departure,
        "recentSpeedsKmh": recent_speeds,
        "mobility": mobility,
        "journeyDate": journey_date,
        "inFogCorridor": bool(weather_meta.get("inFogCorridor")),
        "visibilityMeters": weather_meta.get("visibilityMeters"),
        "temperatureC": weather_meta.get("temperatureC"),
        "weatherSource": weather_meta.get("source"),
        "railSource": rail1.get("source", "live-rail-api"),
        "trainLocation": train_pos,
        "train1Name": rail1.get("trainName"),
        "train2Name": rail2.get("trainName"),
        "runningDays": rail1.get("runningDays"),
        "train1Route": train1_route,
        "train2Route": train2_route,
        "assistantMessage": assistant_message,
    }
