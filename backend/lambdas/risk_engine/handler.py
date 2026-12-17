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
except ImportError:
    from engine import evaluate_connection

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

CORS_HEADERS: dict[str, str] = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "OPTIONS,POST",
}

_TRIP_IDENTITY_KEYS = ("train1No", "train2No", "stationCode")


def _clean_env(env: Mapping[str, str], key: str, default: str | None = None) -> str | None:
    raw = env.get(key)
    if isinstance(raw, str) and raw.strip():
        return raw.strip()
    return default


def get_config(env: Mapping[str, str] | None = None) -> dict[str, str | None]:
    if env is None:
        env = os.environ
    return {
        "endpoint_url": _clean_env(env, "AWS_ENDPOINT_URL", None),
        "region_name": _clean_env(env, "AWS_REGION", "ap-south-1"),
        "trips_table": _clean_env(env, "TRIPS_TABLE", "TripsTable"),
        "stations_table": _clean_env(env, "STATIONS_TABLE", "StationsTable"),
        "sns_topic_arn": _clean_env(env, "SNS_TOPIC_ARN", None),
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
) -> bool:
    if not should_publish_alert(
        previous_status, result["status"], force_alert=force_alert
    ):
        return False

    topic_arn = sns_topic_arn.strip() if isinstance(sns_topic_arn, str) else ""
    if not topic_arn:
        logger.warning(
            "SNS_TOPIC_ARN is not configured; skipping alert publish for trip %s",
            result.get("tripId") or trip.get("tripId"),
        )
        return False

    status = result["status"]
    trip_id = result.get("tripId") or trip.get("tripId", "")
    station_code = trip.get("stationCode", "")
    message = format_alert_message(trip, result, station_data=station_data)
    subject = f"Fog-Mode {status}: {trip_id} ({station_code})"[:100]

    sns_client.publish(
        TopicArn=topic_arn,
        Subject=subject,
        Message=message,
    )
    return True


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


def _handle_api_gateway(
    event: dict[str, Any], config: dict[str, str | None]
) -> dict[str, Any]:
    try:
        method, path, err_resp = _extract_method_and_path(event)
        if err_resp is not None:
            return err_resp

        if method == "OPTIONS":
            return _http_response(200, "")
        if method is not None and method != "POST":
            return _http_response(405, {"error": "Method not allowed; expected POST"})

        if path is not None and not path.rstrip("/").endswith("/evaluate-trip"):
            return _http_response(404, {"error": "Route not found"})

        payload, err_resp = _parse_api_body(event)
        if err_resp is not None or payload is None:
            assert err_resp is not None
            return err_resp

        if "forceAlert" in payload and not isinstance(payload["forceAlert"], bool):
            return _http_response(400, {"error": "forceAlert must be a boolean"})
        force_alert = bool(payload.get("forceAlert", False))

        trip_id = payload.get("tripId")
        if not isinstance(trip_id, str) or not trip_id.strip():
            return _http_response(400, {"error": "tripId must be a non-empty string"})

        region_name = config["region_name"] or "ap-south-1"
        trips_table_name = config["trips_table"] or "TripsTable"
        stations_table_name = config["stations_table"] or "StationsTable"

        dynamodb, sns_client = create_clients(config["endpoint_url"], region_name)
        trips_table = dynamodb.Table(trips_table_name)
        stations_table = dynamodb.Table(stations_table_name)

        existing = trips_table.get_item(Key={"tripId": trip_id}).get("Item")
        overrides = {k: v for k, v in payload.items() if k != "forceAlert"}

        if existing is not None:
            stored_trip = from_dynamodb(existing)
            previous_status = stored_trip.get("status")
            trip_to_eval = {**stored_trip, **overrides}
        else:
            previous_status = None
            if not all(key in overrides for key in _TRIP_IDENTITY_KEYS):
                return _http_response(404, {"error": f"Trip '{trip_id}' not found"})
            trip_to_eval = overrides

        station_code = trip_to_eval.get("stationCode")
        if not isinstance(station_code, str) or not station_code.strip():
            return _http_response(
                400, {"error": "stationCode must be a non-empty string"}
            )

        station_item = stations_table.get_item(
            Key={"stationCode": station_code}
        ).get("Item")
        if station_item is None:
            return _http_response(
                404, {"error": f"Station '{station_code}' not found"}
            )
        station_data = from_dynamodb(station_item)

        try:
            result = evaluate_connection(trip_to_eval, station_data)
        except (KeyError, TypeError, ValueError) as exc:
            return _http_response(400, {"error": str(exc)})

        alert_sent = evaluate_and_publish_alert(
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

        response_body = {
            **result,
            "updatedAt": updated_at,
            "alertSent": alert_sent,
        }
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

            result = evaluate_connection(trip, station_data)
            alert_sent = evaluate_and_publish_alert(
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

            results.append(
                from_dynamodb(
                    {
                        **result,
                        "updatedAt": updated_at,
                        "alertSent": alert_sent,
                    }
                )
            )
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
