from __future__ import annotations

from datetime import datetime
import math
import re

__all__ = ["evaluate_connection"]

_HHMM_RE = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")

_MOBILITY_MULTIPLIERS: dict[str, float] = {
    "standard": 1.0,
    "luggage": 1.3,
    "wheelchair": 1.8,
}

_REQUIRED_TRIP_KEYS = (
    "tripId",
    "train1No",
    "train2No",
    "stationCode",
    "fromPlatform",
    "toPlatform",
    "estimatedArrival",
    "scheduledDeparture",
    "mobility",
    "recentSpeedsKmh",
    "inFogCorridor",
    "currentHourIst",
)

_REQUIRED_STATION_KEYS = ("transferMatrix", "fallbacks")
_REQUIRED_FALLBACK_KEYS = ("trainNo", "name", "departure", "platform")


def _require_non_empty_str(value: object, field_name: str) -> str:
    if not isinstance(value, str):
        raise TypeError(f"{field_name} must be a str")
    if not value.strip():
        raise ValueError(f"{field_name} must be a non-empty str")
    return value


def _require_non_negative_int(value: object, field_name: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise TypeError(f"{field_name} must be an int")
    if value < 0:
        raise ValueError(f"{field_name} must be >= 0")
    return value


def _parse_hhmm(value: object, field_name: str) -> int:
    if not isinstance(value, str):
        raise TypeError(f"{field_name} must be a str")
    if _HHMM_RE.fullmatch(value) is None:
        raise ValueError(f"{field_name} must be a valid 'HH:MM' string")
    hour_str, minute_str = value.split(":")
    return int(hour_str) * 60 + int(minute_str)


def _parse_timestamp(value: object, field_name: str) -> tuple[str, int | datetime]:
    if not isinstance(value, str):
        raise TypeError(f"{field_name} must be a str")
    if _HHMM_RE.fullmatch(value) is not None:
        hour_str, minute_str = value.split(":")
        return ("hhmm", int(hour_str) * 60 + int(minute_str))

    if value != value.strip() or ("T" not in value and "t" not in value and " " not in value):
        raise ValueError(
            f"{field_name} must be a valid 'HH:MM' or ISO 8601 datetime string"
        )
    try:
        dt = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(
            f"{field_name} must be a valid 'HH:MM' or ISO 8601 datetime string"
        ) from exc
    return ("iso", dt)


def _validate_and_parse_inputs(
    trip: dict, station_data: dict
) -> tuple[dict, list[tuple[dict, int]]]:
    if not isinstance(trip, dict):
        raise TypeError("trip must be a dict")
    if not isinstance(station_data, dict):
        raise TypeError("station_data must be a dict")

    for key in _REQUIRED_TRIP_KEYS:
        if key not in trip:
            raise KeyError(f"Missing required trip key: {key}")

    for key in _REQUIRED_STATION_KEYS:
        if key not in station_data:
            raise KeyError(f"Missing required station_data key: {key}")

    trip_id = _require_non_empty_str(trip["tripId"], "tripId")
    _require_non_empty_str(trip["train1No"], "train1No")
    _require_non_empty_str(trip["train2No"], "train2No")
    _require_non_empty_str(trip["stationCode"], "stationCode")

    from_platform = _require_non_negative_int(trip["fromPlatform"], "fromPlatform")
    to_platform = _require_non_negative_int(trip["toPlatform"], "toPlatform")

    arr_kind, arr_val = _parse_timestamp(trip["estimatedArrival"], "estimatedArrival")
    dep_kind, dep_val = _parse_timestamp(
        trip["scheduledDeparture"], "scheduledDeparture"
    )
    if arr_kind != dep_kind:
        raise ValueError(
            "estimatedArrival and scheduledDeparture must use the same timestamp format"
        )
    if arr_kind == "iso":
        assert isinstance(arr_val, datetime) and isinstance(dep_val, datetime)
        if (arr_val.tzinfo is None) != (dep_val.tzinfo is None):
            raise ValueError(
                "estimatedArrival and scheduledDeparture must both be naive or both be timezone-aware"
            )

    mobility = trip["mobility"]
    if not isinstance(mobility, str):
        raise TypeError("mobility must be a str")
    if mobility not in _MOBILITY_MULTIPLIERS:
        raise ValueError(
            f"Unsupported mobility '{mobility}'; expected one of {tuple(_MOBILITY_MULTIPLIERS)}"
        )

    recent_speeds = trip["recentSpeedsKmh"]
    if not isinstance(recent_speeds, list):
        raise TypeError("recentSpeedsKmh must be a list")
    for idx, speed in enumerate(recent_speeds):
        if not isinstance(speed, (int, float)) or isinstance(speed, bool):
            raise TypeError(f"recentSpeedsKmh[{idx}] must be an int or float")
        if not math.isfinite(speed) or speed < 0:
            raise ValueError(
                f"recentSpeedsKmh[{idx}] must be a finite number >= 0"
            )

    in_fog_corridor = trip["inFogCorridor"]
    if not isinstance(in_fog_corridor, bool):
        raise TypeError("inFogCorridor must be a bool")

    current_hour_ist = trip["currentHourIst"]
    if not isinstance(current_hour_ist, int) or isinstance(current_hour_ist, bool):
        raise TypeError("currentHourIst must be an int")
    if not (0 <= current_hour_ist <= 23):
        raise ValueError("currentHourIst must be between 0 and 23")

    transfer_matrix = station_data["transferMatrix"]
    if not isinstance(transfer_matrix, dict):
        raise TypeError("transferMatrix must be a dict")
    for k, v in transfer_matrix.items():
        if not isinstance(k, str):
            raise TypeError("transferMatrix keys must be str")
        if not isinstance(v, int) or isinstance(v, bool):
            raise TypeError(f"transferMatrix['{k}'] must be an int")
        if v < 0:
            raise ValueError(f"transferMatrix['{k}'] must be >= 0")

    fallbacks = station_data["fallbacks"]
    if not isinstance(fallbacks, list):
        raise TypeError("fallbacks must be a list")
    parsed_fallbacks: list[tuple[dict, int]] = []
    for idx, fb in enumerate(fallbacks):
        if not isinstance(fb, dict):
            raise TypeError(f"fallbacks[{idx}] must be a dict")
        for key in _REQUIRED_FALLBACK_KEYS:
            if key not in fb:
                raise KeyError(f"Missing required fallbacks[{idx}] key: {key}")
        _require_non_empty_str(fb["trainNo"], f"fallbacks[{idx}].trainNo")
        _require_non_empty_str(fb["name"], f"fallbacks[{idx}].name")
        fb_mins = _parse_hhmm(fb["departure"], f"fallbacks[{idx}].departure")
        _require_non_negative_int(fb["platform"], f"fallbacks[{idx}].platform")
        parsed_fallbacks.append((fb, fb_mins))

    parsed_trip = {
        "tripId": trip_id,
        "fromPlatform": from_platform,
        "toPlatform": to_platform,
        "arr_kind": arr_kind,
        "arr_val": arr_val,
        "dep_val": dep_val,
        "mobility": mobility,
        "recentSpeedsKmh": recent_speeds,
        "inFogCorridor": in_fog_corridor,
        "currentHourIst": current_hour_ist,
    }
    return parsed_trip, parsed_fallbacks


def _compute_raw_buffer_mins(
    arr_kind: str, arr_val: int | datetime, dep_val: int | datetime
) -> int | float:
    if arr_kind == "hhmm":
        assert isinstance(arr_val, int) and isinstance(dep_val, int)
        diff = dep_val - arr_val
        if diff < -720:
            diff += 1440
        return diff

    assert isinstance(arr_val, datetime) and isinstance(dep_val, datetime)
    diff_seconds = (dep_val - arr_val).total_seconds()
    if diff_seconds % 60 == 0:
        return int(diff_seconds // 60)
    return diff_seconds / 60.0


def _compute_status_and_score(effective_buffer: int | float) -> tuple[str, int]:
    if effective_buffer >= 25:
        status = "SAFE"
        if effective_buffer <= 45:
            score = round(35 - (effective_buffer - 25))
        else:
            score = max(5, round(15 - (effective_buffer - 45) / 5))
        return status, int(score)

    if effective_buffer >= 10:
        status = "AT_RISK"
        score = max(45, min(75, round(75 - (effective_buffer - 10) * 2)))
        return status, int(score)

    status = "CRITICAL"
    if effective_buffer >= 0:
        score = max(80, min(89, round(80 + (9 - effective_buffer))))
    else:
        score = min(99, round(89 + (-effective_buffer) / 3))
    return status, int(score)


def _select_fallback(
    arr_kind: str,
    arr_val: int | datetime,
    parsed_fallbacks: list[tuple[dict, int]],
    required_mins: int,
) -> dict | None:
    if not parsed_fallbacks:
        return None

    if arr_kind == "hhmm":
        assert isinstance(arr_val, int)
        arr_clock: int | float = arr_val
    else:
        assert isinstance(arr_val, datetime)
        if arr_val.second or arr_val.microsecond:
            arr_clock = (
                arr_val.hour * 60
                + arr_val.minute
                + (arr_val.second + arr_val.microsecond / 1_000_000) / 60.0
            )
        else:
            arr_clock = arr_val.hour * 60 + arr_val.minute

    best_fb: dict | None = None
    best_buffer: int | float | None = None

    for fb, fb_mins in parsed_fallbacks:
        diff: int | float = fb_mins - arr_clock
        if diff < -720:
            diff += 1440
        if diff >= required_mins:
            if best_buffer is None or diff < best_buffer:
                best_buffer = diff
                best_fb = fb

    if best_fb is None or best_buffer is None:
        return None

    return {
        "trainNo": best_fb["trainNo"],
        "name": best_fb["name"],
        "departure": best_fb["departure"],
        "platform": best_fb["platform"],
        "bufferAfterArrivalMins": best_buffer,
    }


def evaluate_connection(trip: dict, station_data: dict) -> dict:
    parsed_trip, parsed_fallbacks = _validate_and_parse_inputs(trip, station_data)

    raw_buffer_mins = _compute_raw_buffer_mins(
        parsed_trip["arr_kind"], parsed_trip["arr_val"], parsed_trip["dep_val"]
    )

    from_pf = parsed_trip["fromPlatform"]
    to_pf = parsed_trip["toPlatform"]
    transfer_matrix = station_data["transferMatrix"]
    k1 = f"{from_pf}-{to_pf}"
    k2 = f"{to_pf}-{from_pf}"
    if k1 in transfer_matrix:
        base_platform_penalty = transfer_matrix[k1]
    elif k2 in transfer_matrix:
        base_platform_penalty = transfer_matrix[k2]
    else:
        base_platform_penalty = max(2, abs(from_pf - to_pf) * 2)

    mobility = parsed_trip["mobility"]
    mobility_multiplier = _MOBILITY_MULTIPLIERS[mobility]
    adjusted_transfer_mins = int(round(base_platform_penalty * mobility_multiplier))

    recent_speeds = parsed_trip["recentSpeedsKmh"]
    avg_speed: float | None = (
        sum(recent_speeds) / len(recent_speeds) if recent_speeds else None
    )
    current_hour_ist = parsed_trip["currentHourIst"]
    if (
        parsed_trip["inFogCorridor"] is True
        and (current_hour_ist >= 23 or current_hour_ist < 7)
        and avg_speed is not None
        and avg_speed < 35
    ):
        fog_velocity_penalty_mins = int(
            min(35, max(10, round((35 - avg_speed) * 1.2 + 10)))
        )
    else:
        fog_velocity_penalty_mins = 0

    effective_buffer_mins = (
        raw_buffer_mins - adjusted_transfer_mins - fog_velocity_penalty_mins
    )
    status, risk_score = _compute_status_and_score(effective_buffer_mins)

    fallback = None
    if status == "CRITICAL":
        required_mins = fog_velocity_penalty_mins + adjusted_transfer_mins
        fallback = _select_fallback(
            parsed_trip["arr_kind"],
            parsed_trip["arr_val"],
            parsed_fallbacks,
            required_mins,
        )

    reasons: list[str] = []
    if fog_velocity_penalty_mins > 0 and avg_speed is not None:
        reasons.append(
            f"Night fog corridor velocity decay (avg {avg_speed:.1f} km/h): +{fog_velocity_penalty_mins}m penalty"
        )
    if base_platform_penalty > 0:
        reasons.append(
            f"Platform {from_pf} to {to_pf} transfer walk: {base_platform_penalty}m base"
        )
    if mobility != "standard":
        reasons.append(
            f"Mobility adjustment ({mobility}, {mobility_multiplier}x): {adjusted_transfer_mins}m adjusted transfer"
        )

    return {
        "tripId": parsed_trip["tripId"],
        "status": status,
        "riskScore": risk_score,
        "effectiveBufferMins": effective_buffer_mins,
        "rawBufferMins": raw_buffer_mins,
        "platformPenaltyMins": base_platform_penalty,
        "adjustedTransferMins": adjusted_transfer_mins,
        "fogVelocityPenaltyMins": fog_velocity_penalty_mins,
        "mobilityMultiplier": mobility_multiplier,
        "reasons": reasons,
        "fallback": fallback,
    }
