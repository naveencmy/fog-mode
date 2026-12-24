from __future__ import annotations

import base64
from collections.abc import Mapping
from datetime import datetime, timezone
from decimal import Decimal
import json
import logging
import math
import os
from typing import Any

import boto3

try:
    from .engine import evaluate_connection
    from .live_data import (
        ResolveJourneyError,
        enrich_trip_with_live_data,
        fetch_live_fog_status,
        fetch_live_train_status,
        resolve_journey_live,
    )
    from .recovery import build_recovery_snapshot, evaluate_feed_confidence
    from .secrets_client import (
        SecretsManagerError,
        get_secrets,
        resolve_secrets_endpoint,
    )
except ImportError:
    from engine import evaluate_connection
    from live_data import (
        ResolveJourneyError,
        enrich_trip_with_live_data,
        fetch_live_fog_status,
        fetch_live_train_status,
        resolve_journey_live,
    )
    from recovery import build_recovery_snapshot, evaluate_feed_confidence
    from secrets_client import (
        SecretsManagerError,
        get_secrets,
        resolve_secrets_endpoint,
    )

__all__ = [
    "CORS_HEADERS",
    "create_clients",
    "evaluate_and_publish_alert",
    "format_alert_message",
    "from_dynamodb",
    "get_config",
    "lambda_handler",
    "should_publish_alert",
    "to_dynamodb",
]

logger = logging.getLogger(__name__)

_SNAPSHOT_CACHE: dict[str, dict[str, Any]] = {}
_IDEMPOTENCY_CACHE: dict[str, str] = {}
_MAX_SNAPSHOT_CACHE = 256

CORS_HEADERS: dict[str, str] = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
}


def _resolve_cors_headers(event: Mapping[str, Any] | None = None) -> dict[str, str]:
    raw_allowed = os.environ.get("CORS_ALLOWED_ORIGINS", "").strip()
    if not raw_allowed or raw_allowed == "*":
        return dict(CORS_HEADERS)

    allowed = [o.strip().rstrip("/") for o in raw_allowed.split(",") if o.strip()]
    req_origin = ""
    if isinstance(event, Mapping):
        headers = event.get("headers") or {}
        if isinstance(headers, Mapping):
            for k, v in headers.items():
                if str(k).lower() == "origin" and isinstance(v, str):
                    req_origin = v.strip().rstrip("/")
                    break

    matched = req_origin if req_origin and req_origin in allowed else (allowed[0] if allowed else "")
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": matched,
        "Access-Control-Allow-Headers": "Content-Type,Authorization,Idempotency-Key",
        "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
        "Vary": "Origin",
    }

_TRIP_IDENTITY_KEYS = ("train1No", "train2No", "stationCode")


def _clean_env(env: Mapping[str, str], key: str, default: str | None = None) -> str | None:
    raw = env.get(key)
    if isinstance(raw, str) and raw.strip():
        return raw.strip()
    return default


def _secrets_source_label() -> str:
    return (
        "localstack-secrets-manager"
        if resolve_secrets_endpoint()
        else "aws-secrets-manager"
    )


def get_config(env: Mapping[str, str] | None = None) -> dict[str, str | None]:
    if env is None:
        env = os.environ
    aws_endpoint = _clean_env(env, "AWS_ENDPOINT_URL", None)
    localstack_endpoint = _clean_env(env, "LOCALSTACK_ENDPOINT", None)
    use_localstack = (_clean_env(env, "USE_LOCALSTACK", "") or "").lower() in (
        "1",
        "true",
        "yes",
        "on",
    )
    endpoint_url = (
        aws_endpoint
        or localstack_endpoint
        or ("http://localhost:4566" if use_localstack else None)
    )
    return {
        "endpoint_url": endpoint_url,
        "region_name": _clean_env(env, "AWS_REGION", "ap-south-1"),
        "trips_table": _clean_env(env, "TRIPS_TABLE", "TripsTable"),
        "stations_table": _clean_env(env, "STATIONS_TABLE", "StationsTable"),
        "sns_topic_arn": _clean_env(env, "SNS_TOPIC_ARN", None),
        "secret_name": _clean_env(env, "SECRET_NAME", None),
    }


def create_clients(endpoint_url: str | None, region_name: str) -> tuple[Any, Any]:
    client_kwargs: dict[str, Any] = {"region_name": region_name}
    if isinstance(endpoint_url, str) and endpoint_url.strip():
        client_kwargs["endpoint_url"] = endpoint_url.strip()
        client_kwargs["aws_access_key_id"] = (
            os.environ.get("AWS_ACCESS_KEY_ID") or ""
        ).strip() or "test"
        client_kwargs["aws_secret_access_key"] = (
            os.environ.get("AWS_SECRET_ACCESS_KEY") or ""
        ).strip() or "test"
    dynamodb_resource = boto3.resource("dynamodb", **client_kwargs)
    sns_client = boto3.client("sns", **client_kwargs)
    return dynamodb_resource, sns_client


def from_dynamodb(value: Any) -> Any:
    if isinstance(value, Decimal):
        if not value.is_finite():
            raise ValueError("Non-finite Decimal value")
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: from_dynamodb(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [from_dynamodb(item) for item in value]
    if isinstance(value, set):
        return {from_dynamodb(item) for item in value}
    return value


def to_dynamodb(value: Any) -> Any:
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("Non-finite float value")
        return Decimal(str(value))
    if isinstance(value, Decimal):
        if not value.is_finite():
            raise ValueError("Non-finite Decimal value")
        return value
    if isinstance(value, dict):
        return {k: to_dynamodb(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_dynamodb(item) for item in value]
    if isinstance(value, set):
        return {to_dynamodb(item) for item in value}
    return value


def should_publish_alert(
    previous_status: str | None,
    current_status: str,
    force_alert: bool = False,
) -> bool:
    if current_status not in ("AT_RISK", "CRITICAL"):
        return False
    if previous_status is None:
        return True
    if previous_status != current_status:
        return True
    return bool(force_alert)


def _format_buffer_mins(value: int | float) -> str:
    if isinstance(value, int) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(round(float(value), 1))


def format_alert_message(
    trip: dict[str, Any],
    result: dict[str, Any],
    station_data: dict[str, Any] | None = None,
) -> str:
    status = result["status"]
    trip_id = result.get("tripId") or trip.get("tripId", "")
    train1 = trip.get("train1No", "")
    train2 = trip.get("train2No", "")
    station_code = trip.get("stationCode", "")
    buf_str = _format_buffer_mins(result["effectiveBufferMins"])
    risk_score = result["riskScore"]

    message = (
        f"[FOG-MODE {status}] {trip_id}: Train {train1} -> {train2} "
        f"at {station_code}. Effective buffer: {buf_str}m (Risk {risk_score}/100)."
    )

    if status == "CRITICAL":
        fallback = result.get("fallback")
        if isinstance(fallback, dict):
            message += (
                f" Fallback: {fallback['trainNo']} {fallback['name']} "
                f"dep {fallback['departure']} PF {fallback['platform']}."
            )
        else:
            message += " No fallback train available."

    return message


def evaluate_and_publish_alert(
    sns_client: Any,
    sns_topic_arn: str | None,
    trip: dict[str, Any],
    result: dict[str, Any],
    previous_status: str | None,
    force_alert: bool = False,
    station_data: dict[str, Any] | None = None,
) -> tuple[bool, str | None]:
    if not should_publish_alert(
        previous_status, result["status"], force_alert=force_alert
    ):
        return False, None

    topic_arn = sns_topic_arn.strip() if isinstance(sns_topic_arn, str) else ""
    if not topic_arn:
        logger.warning(
            "SNS_TOPIC_ARN is not configured; skipping alert publish for trip %s",
            result.get("tripId") or trip.get("tripId"),
        )
        return False, None

    status = result["status"]
    trip_id = result.get("tripId") or trip.get("tripId", "")
    station_code = trip.get("stationCode", "")
    message = format_alert_message(trip, result, station_data=station_data)
    subject = f"Fog-Mode {status}: {trip_id} ({station_code})"[:100]

    pub_resp = sns_client.publish(
        TopicArn=topic_arn,
        Subject=subject,
        Message=message,
    )
    msg_id = pub_resp.get("MessageId") if isinstance(pub_resp, dict) else None
    return True, str(msg_id) if msg_id else None


def _http_response(status_code: int, payload: Any) -> dict[str, Any]:
    body = "" if payload == "" else json.dumps(from_dynamodb(payload))
    return {
        "statusCode": status_code,
        "headers": dict(CORS_HEADERS),
        "body": body,
    }


def _is_scheduled_event(event: dict[str, Any]) -> bool:
    if event.get("source") in ("fog-mode.scheduler", "aws.events"):
        return True
    if event.get("detail-type") == "Scheduled Event":
        return True
    return False


def _is_api_gateway_event(event: dict[str, Any]) -> bool:
    if "httpMethod" in event:
        return True
    request_context = event.get("requestContext")
    if isinstance(request_context, dict) and "http" in request_context:
        return True
    if "rawPath" in event or "path" in event or "body" in event:
        return True
    return False


def _extract_method_and_path(
    event: dict[str, Any],
) -> tuple[str | None, str | None, dict[str, Any] | None]:
    method: str | None = None

    if "requestContext" in event:
        request_context = event["requestContext"]
        if not isinstance(request_context, dict):
            return None, None, _http_response(400, {"error": "Invalid requestContext"})
        if "http" in request_context:
            http_obj = request_context["http"]
            if not isinstance(http_obj, dict):
                return (
                    None,
                    None,
                    _http_response(400, {"error": "Invalid requestContext.http"}),
                )
            if "method" in http_obj and http_obj["method"] is not None:
                if not isinstance(http_obj["method"], str):
                    return (
                        None,
                        None,
                        _http_response(400, {"error": "Invalid HTTP method"}),
                    )
                method = http_obj["method"].strip().upper()

    if "httpMethod" in event:
        raw_method = event["httpMethod"]
        if not isinstance(raw_method, str):
            return None, None, _http_response(400, {"error": "Invalid httpMethod"})
        method = raw_method.strip().upper()

    path: str | None = None
    if "rawPath" in event and event["rawPath"] is not None:
        if not isinstance(event["rawPath"], str):
            return None, None, _http_response(400, {"error": "Invalid rawPath"})
        path = event["rawPath"]
    elif "path" in event and event["path"] is not None:
        if not isinstance(event["path"], str):
            return None, None, _http_response(400, {"error": "Invalid path"})
        path = event["path"]

    return method, path, None


def _parse_api_body(event: dict[str, Any]) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    body = event.get("body")
    if body is None or (isinstance(body, str) and not body.strip()):
        return None, _http_response(400, {"error": "Request body is required"})

    if event.get("isBase64Encoded") is True and isinstance(body, str):
        try:
            body = base64.b64decode(body, validate=True).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            return None, _http_response(400, {"error": "Invalid base64 request body"})

    if isinstance(body, str):
        try:
            payload = json.loads(body)
        except json.JSONDecodeError:
            return None, _http_response(400, {"error": "Invalid JSON in request body"})
    else:
        payload = body

    if not isinstance(payload, dict):
        return None, _http_response(
            400, {"error": "Request body must be a JSON object"}
        )

    return payload, None


def _persist_trip(
    trips_table: Any,
    trip_to_eval: dict[str, Any],
    result: dict[str, Any],
    updated_at: str,
) -> None:
    persisted_trip = {
        **trip_to_eval,
        "status": result["status"],
        "riskScore": result["riskScore"],
        "effectiveBufferMins": result["effectiveBufferMins"],
        "reasons": result["reasons"],
        "fallback": result["fallback"],
        "updatedAt": updated_at,
    }
    trips_table.put_item(Item=to_dynamodb(persisted_trip))


def _scan_all_items(table: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    scan_kwargs: dict[str, Any] = {}
    while True:
        response = table.scan(**scan_kwargs)
        items.extend(response.get("Items", []))
        last_evaluated_key = response.get("LastEvaluatedKey")
        if not last_evaluated_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_evaluated_key
    return [from_dynamodb(item) for item in items]


def _handle_api_gateway(
    event: dict[str, Any], config: dict[str, str | None]
) -> dict[str, Any]:
    try:
        method, path, err_resp = _extract_method_and_path(event)
        if err_resp is not None:
            return err_resp

        if method == "OPTIONS":
            return {
                "statusCode": 200,
                "headers": _resolve_cors_headers(event),
                "body": "",
            }

        normalized_path = path.rstrip("/") if path is not None else None

        if method == "GET":
            if normalized_path is not None and normalized_path.endswith("/evaluate-trip"):
                return _http_response(405, {"error": "Method not allowed; expected POST"})

            is_healthz_route = normalized_path is not None and normalized_path.endswith("/healthz")
            is_readyz_route = normalized_path is not None and normalized_path.endswith("/readyz")
            is_trips_route = normalized_path is not None and normalized_path.endswith("/trips")
            is_stations_route = normalized_path is not None and normalized_path.endswith("/stations")
            is_live_train_route = normalized_path is not None and normalized_path.endswith("/live-train")
            is_health_feeds_route = normalized_path is not None and normalized_path.endswith("/v1/health/feeds")
            is_snapshot_route = normalized_path is not None and "/v1/snapshots/" in normalized_path

            app_version = os.environ.get("APP_VERSION", "1.0.0").strip() or "1.0.0"

            if is_healthz_route:
                return _http_response(
                    200,
                    {
                        "status": "ok",
                        "service": "kernelraise-risk-engine",
                        "version": app_version,
                    },
                )

            if is_readyz_route:
                try:
                    region_name = config["region_name"] or "ap-south-1"
                    stations_table_name = config["stations_table"] or "StationsTable"
                    get_secrets(config["secret_name"])
                    dynamodb, _ = create_clients(config["endpoint_url"], region_name)
                    dynamodb.Table(stations_table_name).scan(Limit=1)
                    return _http_response(
                        200,
                        {
                            "status": "ready",
                            "service": "kernelraise-risk-engine",
                            "version": app_version,
                        },
                    )
                except Exception as exc:
                    logger.warning("Readiness check failed: %s", exc)
                    return _http_response(
                        503,
                        {
                            "status": "not_ready",
                            "reason": "backend-dependency-unavailable",
                            "version": app_version,
                        },
                    )

            if is_health_feeds_route:
                freshness_ms = 0
                band = evaluate_feed_confidence(freshness_ms)
                return _http_response(
                    200,
                    {
                        "status": "ok",
                        "confidence_band": band,
                        "data_freshness_ms": freshness_ms,
                        "feeds": {
                            "weather": "open-meteo",
                            "rail": "configured-adapter",
                        },
                    },
                )

            if is_snapshot_route:
                assert normalized_path is not None
                snap_id = normalized_path.rsplit("/v1/snapshots/", 1)[-1].strip()
                snap = _SNAPSHOT_CACHE.get(snap_id)
                if snap is None:
                    return _http_response(404, {"error": f"Snapshot not found: {snap_id}"})
                headers = event.get("headers") or {}
                if_none_match = ""
                if isinstance(headers, Mapping):
                    for k, v in headers.items():
                        if str(k).lower() == "if-none-match" and isinstance(v, str):
                            if_none_match = v.strip().strip('"')
                if if_none_match and if_none_match == snap_id:
                    return {
                        "statusCode": 304,
                        "headers": {**CORS_HEADERS, "ETag": f'"{snap_id}"'},
                        "body": "",
                    }
                return {
                    "statusCode": 200,
                    "headers": {**CORS_HEADERS, "ETag": f'"{snap_id}"'},
                    "body": json.dumps(snap, default=str),
                }

            if not is_trips_route and not is_stations_route and not is_live_train_route:
                return _http_response(404, {"error": "Route not found"})

            region_name = config["region_name"] or "ap-south-1"
            trips_table_name = config["trips_table"] or "TripsTable"
            stations_table_name = config["stations_table"] or "StationsTable"
            secrets = get_secrets(config["secret_name"])
            secrets_source = _secrets_source_label()
            dynamodb, _ = create_clients(config["endpoint_url"], region_name)

            if is_live_train_route:
                query_params = event.get("queryStringParameters") or {}
                train_no = str(query_params.get("trainNo") or "").strip() if isinstance(query_params, dict) else ""
                if not train_no:
                    return _http_response(400, {"error": "Missing required query parameter: trainNo"})

                rail_status = fetch_live_train_status(train_no, secrets=secrets)
                weather_status: dict[str, Any] | None = None
                current_station = rail_status.get("currentStation")
                if isinstance(current_station, str) and current_station.strip():
                    stations = _scan_all_items(dynamodb.Table(stations_table_name))
                    needle = current_station.strip().lower()
                    matched_station = next(
                        (
                            s
                            for s in stations
                            if str(s.get("stationCode", "")).lower() == needle
                            or needle in str(s.get("name", "")).lower()
                        ),
                        None,
                    )
                    if matched_station and matched_station.get("lat") is not None and matched_station.get("lon") is not None:
                        weather_status = fetch_live_fog_status(
                            float(matched_station["lat"]),
                            float(matched_station["lon"]),
                            secrets=secrets,
                        )

                return _http_response(
                    200,
                    {
                        "trainNo": train_no,
                        "rail": rail_status,
                        "weather": weather_status,
                        "secretsLoaded": True,
                        "secretsSource": secrets_source,
                    },
                )

            if is_trips_route:
                raw_trips = _scan_all_items(dynamodb.Table(trips_table_name))
                active_trips = [t for t in raw_trips if not _is_inactive_trip(t)]
                return _http_response(
                    200,
                    {
                        "trips": active_trips,
                        "secretsLoaded": True,
                        "secretsSource": secrets_source,
                    },
                )

            stations = _scan_all_items(dynamodb.Table(stations_table_name))
            normalized_stations = [
                {
                    **s,
                    "stationName": s.get("stationName") or s.get("name") or s.get("stationCode", ""),
                }
                for s in stations
                if isinstance(s, dict) and s.get("stationCode")
            ]
            return _http_response(
                200,
                {
                    "stations": normalized_stations,
                    "secretsLoaded": True,
                    "secretsSource": secrets_source,
                },
            )

        if method is not None and method != "POST":
            return _http_response(405, {"error": "Method not allowed; expected GET or POST"})

        is_resolve_journey = normalized_path is not None and normalized_path.endswith("/resolve-journey")
        is_recovery_suggestions = normalized_path is not None and (
            normalized_path.endswith("/v1/suggestions/recovery")
            or normalized_path.endswith("/recovery")
        )
        if (
            normalized_path is not None
            and not normalized_path.endswith("/evaluate-trip")
            and not is_resolve_journey
            and not is_recovery_suggestions
        ):
            return _http_response(404, {"error": "Route not found"})

        payload, err_resp = _parse_api_body(event)
        if err_resp is not None or payload is None:
            assert err_resp is not None
            return err_resp

        if is_recovery_suggestions:
            headers = event.get("headers") or {}
            idem_key = ""
            if isinstance(headers, Mapping):
                for k, v in headers.items():
                    if str(k).lower() == "idempotency-key" and isinstance(v, str):
                        idem_key = v.strip()
            if idem_key and idem_key in _IDEMPOTENCY_CACHE:
                existing_id = _IDEMPOTENCY_CACHE[idem_key]
                existing_snap = _SNAPSHOT_CACHE.get(existing_id)
                if existing_snap is not None:
                    return {
                        "statusCode": 200,
                        "headers": {**CORS_HEADERS, "ETag": f'"{existing_id}"'},
                        "body": json.dumps(existing_snap, default=str),
                    }
            freshness_ms = int(payload.get("dataFreshnessMs") or 0)
            coverage = float(payload.get("coverage") if payload.get("coverage") is not None else 1.0)
            missing_core = bool(payload.get("missingCore", False))
            snapshot = build_recovery_snapshot(
                payload,
                data_freshness_ms=freshness_ms,
                coverage=coverage,
                missing_core=missing_core,
            )
            if not snapshot.get("suggestions"):
                snapshot = {
                    **snapshot,
                    "status": "standby",
                    "alternatives": [],
                    "message": "No alternate train required right now",
                }
            snap_id = snapshot["snapshot_id"]
            if len(_SNAPSHOT_CACHE) >= _MAX_SNAPSHOT_CACHE:
                _SNAPSHOT_CACHE.clear()
                _IDEMPOTENCY_CACHE.clear()
            _SNAPSHOT_CACHE[snap_id] = snapshot
            if idem_key:
                _IDEMPOTENCY_CACHE[idem_key] = snap_id
            return {
                "statusCode": 200,
                "headers": {**CORS_HEADERS, "ETag": f'"{snap_id}"'},
                "body": json.dumps(snapshot, default=str),
            }

        if is_resolve_journey:
            train1_q = str(payload.get("train1Query") or payload.get("train1No") or "").strip()
            train2_q = str(payload.get("train2Query") or payload.get("train2No") or "").strip()
            journey_date = str(payload.get("journeyDate") or "").strip() or datetime.now(timezone.utc).date().isoformat()
            mobility = str(payload.get("mobility") or "standard").strip() or "standard"
            if not train1_q or not train2_q:
                return _http_response(
                    400,
                    {
                        "errorCode": "TRAIN_NOT_FOUND",
                        "message": "Please enter both an inbound train and a connecting train to resolve your transfer.",
                    },
                )
            if train1_q.lower() == train2_q.lower():
                return _http_response(
                    400,
                    {
                        "errorCode": "SAME_TRAIN_SELECTED",
                        "message": "Inbound and connecting trains must be different. Please choose two separate train numbers to resolve your transfer.",
                    },
                )
            region_name = config["region_name"] or "ap-south-1"
            stations_table_name = config["stations_table"] or "StationsTable"
            secrets = get_secrets(config["secret_name"])
            secrets_source = _secrets_source_label()
            dynamodb, _ = create_clients(config["endpoint_url"], region_name)
            stations_list = _scan_all_items(dynamodb.Table(stations_table_name))
            stations_by_code = {
                str(s["stationCode"]).upper(): from_dynamodb(s)
                for s in stations_list
                if isinstance(s, dict) and s.get("stationCode")
            }
            try:
                resolved = resolve_journey_live(
                    train1_q,
                    train2_q,
                    journey_date,
                    mobility,
                    stations_by_code,
                    secrets=secrets,
                )
            except ResolveJourneyError as exc:
                return _http_response(
                    exc.status_code,
                    {
                        "errorCode": exc.error_code,
                        "message": exc.message,
                        "secretsLoaded": True,
                        "secretsSource": secrets_source,
                    },
                )
            return _http_response(
                200,
                {
                    **resolved,
                    "secretsLoaded": True,
                    "secretsSource": secrets_source,
                },
            )

        if "forceAlert" in payload and not isinstance(payload["forceAlert"], bool):
            return _http_response(400, {"error": "forceAlert must be a boolean"})
        force_alert = bool(payload.get("forceAlert", False))

        trip_id = payload.get("tripId")
        if not isinstance(trip_id, str) or not trip_id.strip():
            return _http_response(400, {"error": "tripId must be a non-empty string"})

        region_name = config["region_name"] or "ap-south-1"
        trips_table_name = config["trips_table"] or "TripsTable"
        stations_table_name = config["stations_table"] or "StationsTable"

        secrets = get_secrets(config["secret_name"])
        secrets_source = _secrets_source_label()
        dynamodb, sns_client = create_clients(config["endpoint_url"], region_name)
        trips_table = dynamodb.Table(trips_table_name)
        stations_table = dynamodb.Table(stations_table_name)

        existing = trips_table.get_item(Key={"tripId": trip_id}).get("Item")
        overrides = {
            k: v
            for k, v in payload.items()
            if k not in {"forceAlert", "source", "isSimulated"}
        }

        if existing is not None:
            stored_trip = from_dynamodb(existing)
            previous_status = stored_trip.get("status")
            trip_to_eval = {**stored_trip, **overrides}
        else:
            previous_status = None
            if not all(key in overrides for key in _TRIP_IDENTITY_KEYS):
                return _http_response(
                    404,
                    {
                        "error": f"Trip '{trip_id}' not found",
                        "errorCode": "TRIP_NOT_FOUND",
                    },
                )
            trip_to_eval = overrides

        station_code = trip_to_eval.get("stationCode")
        if not isinstance(station_code, str) or not station_code.strip():
            return _http_response(
                400, {"error": "stationCode must be a non-empty string"}
            )
        station_code = station_code.strip().upper()
        trip_to_eval["stationCode"] = station_code

        station_item = stations_table.get_item(
            Key={"stationCode": station_code}
        ).get("Item")
        if station_item is None:
            raw_lat = trip_to_eval.get("lat") if trip_to_eval.get("lat") is not None else trip_to_eval.get("stationLat")
            raw_lon = trip_to_eval.get("lon") if trip_to_eval.get("lon") is not None else trip_to_eval.get("stationLon")
            try:
                lat_val = float(raw_lat) if raw_lat is not None else None
                lon_val = float(raw_lon) if raw_lon is not None else None
            except (TypeError, ValueError):
                lat_val = None
                lon_val = None

            if (
                lat_val is not None
                and lon_val is not None
                and math.isfinite(lat_val)
                and math.isfinite(lon_val)
            ):
                station_name = str(trip_to_eval.get("stationName") or station_code).strip() or station_code
                station_data = {
                    "stationCode": station_code,
                    "stationName": station_name,
                    "name": station_name,
                    "lat": lat_val,
                    "lon": lon_val,
                    "defaultTransferMins": 8,
                    "transferMatrix": {},
                    "fallbacks": [],
                }
                try:
                    stations_table.put_item(Item=to_dynamodb(station_data))
                except Exception:
                    logger.debug("Optional StationsTable upsert skipped for %s", station_code)
            else:
                return _http_response(
                    404,
                    {
                        "error": f"Station '{station_code}' not found",
                        "errorCode": "STATION_NOT_FOUND",
                    },
                )
        else:
            station_data = from_dynamodb(station_item)
            station_data.setdefault("transferMatrix", {})
            station_data.setdefault("fallbacks", [])

        source_val = payload.get("source")
        is_sim_override = (
            isinstance(source_val, str) and ("sim" in source_val.lower() or source_val.lower() == "demo")
        ) or payload.get("isSimulated") is True
        explicit_overrides = set(overrides.keys())
        if is_sim_override:
            explicit_overrides |= {"inFogCorridor", "recentSpeedsKmh", "estimatedArrival", "fromPlatform"}
        else:
            explicit_overrides.difference_update(
                {"inFogCorridor", "recentSpeedsKmh", "estimatedArrival", "fromPlatform"}
            )

        overrides.pop("userLocation", None)
        trip_to_eval.pop("userLocation", None)

        trip_to_eval, telemetry_meta = enrich_trip_with_live_data(
            trip_to_eval,
            station_data,
            explicit_overrides=explicit_overrides,
            secrets=secrets,
            stations_by_code={station_code: station_data},
        )
        telemetry_meta = {
            **telemetry_meta,
            "secretsLoaded": True,
            "secretsSource": secrets_source,
        }

        try:
            result = evaluate_connection(trip_to_eval, station_data)
        except (KeyError, TypeError, ValueError) as exc:
            return _http_response(400, {"error": str(exc)})

        alert_sent, sns_message_id = evaluate_and_publish_alert(
            sns_client,
            config["sns_topic_arn"],
            trip_to_eval,
            result,
            previous_status,
            force_alert=force_alert,
            station_data=station_data,
        )

        updated_at = datetime.now(timezone.utc).isoformat()
        _persist_trip(trips_table, trip_to_eval, result, updated_at)

        response_body: dict[str, Any] = {
            **result,
            "updatedAt": updated_at,
            "alertSent": alert_sent,
            "telemetry": telemetry_meta,
        }
        if isinstance(trip_to_eval.get("train1Route"), list):
            response_body["train1Route"] = trip_to_eval["train1Route"]
        if isinstance(trip_to_eval.get("train2Route"), list):
            response_body["train2Route"] = trip_to_eval["train2Route"]
        if sns_message_id:
            response_body["snsMessageId"] = sns_message_id
        return _http_response(200, response_body)
    except Exception as exc:
        logger.exception("Unhandled error handling API Gateway event")
        return _http_response(500, {"error": str(exc) or "Internal server error"})


def _is_inactive_trip(item: dict[str, Any]) -> bool:
    if item.get("active") is False or item.get("isActive") is False:
        return True
    status = item.get("status")
    if isinstance(status, str) and status.strip().upper() == "INACTIVE":
        return True
    return False


def _handle_scheduled_event(
    event: dict[str, Any], config: dict[str, str | None]
) -> dict[str, Any]:
    try:
        secrets = get_secrets(config["secret_name"])
    except SecretsManagerError as exc:
        logger.error(
            "Failed to load Secrets Manager credentials for scheduled scan: %s", exc
        )
        raise

    region_name = config["region_name"] or "ap-south-1"
    trips_table_name = config["trips_table"] or "TripsTable"
    stations_table_name = config["stations_table"] or "StationsTable"

    dynamodb, sns_client = create_clients(config["endpoint_url"], region_name)
    trips_table = dynamodb.Table(trips_table_name)
    stations_table = dynamodb.Table(stations_table_name)

    raw_force_alert = event.get("forceAlert")
    force_alert = raw_force_alert if isinstance(raw_force_alert, bool) else False

    items: list[dict[str, Any]] = []
    scan_kwargs: dict[str, Any] = {}
    while True:
        response = trips_table.scan(**scan_kwargs)
        items.extend(response.get("Items", []))
        last_evaluated_key = response.get("LastEvaluatedKey")
        if not last_evaluated_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_evaluated_key

    station_cache: dict[str, dict[str, Any] | None] = {}
    results: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    skipped_count = 0
    alerts_sent_count = 0

    for item in items:
        if _is_inactive_trip(item):
            skipped_count += 1
            continue

        trip_id = item.get("tripId")
        try:
            trip = from_dynamodb(item)
            previous_status = trip.get("status")

            station_code = trip.get("stationCode")
            if not isinstance(station_code, str) or not station_code.strip():
                raise ValueError("stationCode must be a non-empty string")

            if station_code not in station_cache:
                station_item = stations_table.get_item(
                    Key={"stationCode": station_code}
                ).get("Item")
                station_cache[station_code] = (
                    from_dynamodb(station_item) if station_item is not None else None
                )

            station_data = station_cache[station_code]
            if station_data is None:
                raise ValueError(f"Station '{station_code}' not found")

            trip, telemetry_meta = enrich_trip_with_live_data(
                trip, station_data, secrets=secrets
            )
            result = evaluate_connection(trip, station_data)
            alert_sent, sns_message_id = evaluate_and_publish_alert(
                sns_client,
                config["sns_topic_arn"],
                trip,
                result,
                previous_status,
                force_alert=force_alert,
                station_data=station_data,
            )

            updated_at = datetime.now(timezone.utc).isoformat()
            _persist_trip(trips_table, trip, result, updated_at)

            if alert_sent:
                alerts_sent_count += 1

            item_result: dict[str, Any] = {
                **result,
                "updatedAt": updated_at,
                "alertSent": alert_sent,
                "telemetry": telemetry_meta,
            }
            if sns_message_id:
                item_result["snsMessageId"] = sns_message_id

            results.append(from_dynamodb(item_result))
        except SecretsManagerError as exc:
            logger.error(
                "Secrets Manager error during scheduled scan for trip %s: %s",
                trip_id,
                exc,
            )
            raise
        except Exception as exc:
            logger.exception(
                "Error evaluating trip %s in scheduled scan", trip_id
            )
            errors.append({"tripId": trip_id, "error": str(exc)})

    return {
        "evaluated": len(results),
        "skipped": skipped_count,
        "alertsSent": alerts_sent_count,
        "errors": errors,
        "results": results,
    }


def lambda_handler(event: Any, context: Any) -> dict[str, Any]:
    if not isinstance(event, dict):
        return _http_response(
            400, {"error": "Unsupported event shape or missing request body"}
        )

    config = get_config()

    if _is_scheduled_event(event):
        return _handle_scheduled_event(event, config)

    if _is_api_gateway_event(event):
        return _handle_api_gateway(event, config)

    return _http_response(
        400, {"error": "Unsupported event shape or missing request body"}
    )
