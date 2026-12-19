from __future__ import annotations

import copy
import json
import os
from pathlib import Path
import sys
import time
from typing import Any

import boto3

_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from lambdas.risk_engine import handler  # noqa: E402
from scripts import bootstrap_local  # noqa: E402

DEFAULT_ENDPOINT_URL = bootstrap_local.DEFAULT_ENDPOINT_URL
DEFAULT_REGION = bootstrap_local.DEFAULT_REGION
DEFAULT_TRIPS_TABLE = bootstrap_local.TRIPS_TABLE_NAME
DEFAULT_STATIONS_TABLE = bootstrap_local.STATIONS_TABLE_NAME
DEFAULT_TOPIC_NAME = bootstrap_local.FOG_ALERTS_TOPIC_NAME
DEFAULT_PAUSE_SECONDS = 2

_MANAGED_ENV_KEYS = (
    "AWS_ENDPOINT_URL",
    "AWS_REGION",
    "TRIPS_TABLE",
    "STATIONS_TABLE",
    "SNS_TOPIC_ARN",
    "SECRET_NAME",
    "USE_LOCALSTACK",
    "LOCALSTACK_ENDPOINT",
)
_WRAPPER_SENTINEL = object()

SIMULATION_STAGES: tuple[dict[str, Any], ...] = (
    {
        "stage": 1,
        "title": "Clear approach",
        "payload": {
            "tripId": "TRIP-101",
            "recentSpeedsKmh": [62, 58, 55],
            "estimatedArrival": "02:10",
            "inFogCorridor": True,
            "currentHourIst": 2,
            "isSimulated": True,
        },
    },
    {
        "stage": 2,
        "title": "Entering fog belt",
        "payload": {
            "tripId": "TRIP-101",
            "recentSpeedsKmh": [40, 32, 27],
            "estimatedArrival": "02:14",
            "inFogCorridor": True,
            "currentHourIst": 2,
            "isSimulated": True,
        },
    },
    {
        "stage": 3,
        "title": "Dense fog lock",
        "payload": {
            "tripId": "TRIP-101",
            "recentSpeedsKmh": [26, 20, 16],
            "estimatedArrival": "02:26",
            "inFogCorridor": True,
            "currentHourIst": 2,
            "isSimulated": True,
        },
    },
)


def _resolve_env_str(key: str, default: str) -> str:
    raw = os.environ.get(key)
    if raw is not None and raw.strip():
        return raw.strip()
    return default


def _get_trip_seed(trip_id: str) -> dict[str, Any]:
    for seed in bootstrap_local.TRIP_SEEDS:
        if seed.get("tripId") == trip_id:
            return copy.deepcopy(seed)
    raise ValueError(f"Seed trip '{trip_id}' not found in TRIP_SEEDS")


def reset_trip_101(dynamodb_resource: Any, trips_table_name: str) -> dict[str, Any]:
    seed_item = _get_trip_seed("TRIP-101")
    table = dynamodb_resource.Table(trips_table_name)
    table.put_item(Item=copy.deepcopy(seed_item))
    return seed_item


def _build_api_gateway_event(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "httpMethod": "POST",
        "path": "/evaluate-trip",
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(payload),
        "isBase64Encoded": False,
    }


def _print_stage_summary(
    stage_num: int,
    title: str,
    result: dict[str, Any],
    alerts: list[dict[str, Any]],
) -> None:
    print(f"\n--- Stage {stage_num}: {title} ---")
    print(f"  status                 : {result.get('status')}")
    print(f"  riskScore              : {result.get('riskScore')}")
    print(f"  rawBufferMins          : {result.get('rawBufferMins')}")
    print(f"  adjustedTransferMins   : {result.get('adjustedTransferMins')}")
    print(f"  fogVelocityPenaltyMins : {result.get('fogVelocityPenaltyMins')}")
    print(f"  effectiveBufferMins    : {result.get('effectiveBufferMins')}")
    print(f"  reasons                : {json.dumps(result.get('reasons', []))}")
    fallback = result.get("fallback")
    fallback_display = json.dumps(fallback) if fallback is not None else "None"
    print(f"  fallback               : {fallback_display}")

    if not alerts:
        print("  SNS Alerts             : None (no alert published)")
        return

    for idx, alert in enumerate(alerts, start=1):
        print(f"  SNS Alert #{idx}:")
        print(f"    MessageId : {alert.get('MessageId')}")
        print(f"    TopicArn  : {alert.get('TopicArn')}")
        print(f"    Subject   : {alert.get('Subject')}")
        print(f"    Message   : {alert.get('Message')}")


def run_simulation(pause_seconds: float = DEFAULT_PAUSE_SECONDS) -> list[dict[str, Any]]:
    saved_env: dict[str, str | None] = {
        key: os.environ[key] if key in os.environ else None for key in _MANAGED_ENV_KEYS
    }
    original_boto3_client = boto3.client

    try:
        endpoint_url = _resolve_env_str("AWS_ENDPOINT_URL", DEFAULT_ENDPOINT_URL)
        region_name = _resolve_env_str("AWS_REGION", DEFAULT_REGION)
        trips_table_name = _resolve_env_str("TRIPS_TABLE", DEFAULT_TRIPS_TABLE)
        stations_table_name = _resolve_env_str("STATIONS_TABLE", DEFAULT_STATIONS_TABLE)
        secret_name = _resolve_env_str(
            "SECRET_NAME", bootstrap_local.DEFAULT_SECRET_NAME
        )
        localstack_endpoint = _resolve_env_str("LOCALSTACK_ENDPOINT", endpoint_url)
        use_localstack = _resolve_env_str("USE_LOCALSTACK", "1")

        dynamodb, sns = bootstrap_local.create_clients(endpoint_url, region_name)

        raw_topic_arn = os.environ.get("SNS_TOPIC_ARN")
        if raw_topic_arn is not None and raw_topic_arn.strip():
            sns_topic_arn = raw_topic_arn.strip()
        else:
            sns_topic_arn = str(
                sns.create_topic(Name=DEFAULT_TOPIC_NAME)["TopicArn"]
            )

        desired_env = {
            "AWS_ENDPOINT_URL": endpoint_url,
            "AWS_REGION": region_name,
            "TRIPS_TABLE": trips_table_name,
            "STATIONS_TABLE": stations_table_name,
            "SNS_TOPIC_ARN": sns_topic_arn,
            "SECRET_NAME": secret_name,
            "USE_LOCALSTACK": use_localstack,
            "LOCALSTACK_ENDPOINT": localstack_endpoint,
        }
        for key, value in desired_env.items():
            if not os.environ.get(key, "").strip():
                os.environ[key] = value

        reset_trip_101(dynamodb, trips_table_name)

        print("=" * 72)
        print("Fog-Mode Progressive LocalStack Simulator (TRIP-101 @ NDLS)")
        print(f"Endpoint       : {endpoint_url}")
        print(f"Region         : {region_name}")
        print(f"Trips Table    : {trips_table_name}")
        print(f"Stations Table : {stations_table_name}")
        print(f"SNS Topic ARN  : {sns_topic_arn}")
        print(f"Pre-stage reset: TRIP-101 restored in {trips_table_name}")
        print("=" * 72)

        stage_alerts: list[dict[str, Any]] = []
        wrapped_publish_originals: list[tuple[Any, Any]] = []

        def _wrapped_boto3_client(service_name: str, *args: Any, **kwargs: Any) -> Any:
            client = original_boto3_client(service_name, *args, **kwargs)
            if service_name == "sns":
                real_publish = client.publish
                if getattr(real_publish, "_fog_sim_wrapped", None) is not _WRAPPER_SENTINEL:

                    def _wrapped_publish(*pub_args: Any, **pub_kwargs: Any) -> Any:
                        response = real_publish(*pub_args, **pub_kwargs)
                        stage_alerts.append(
                            {
                                "MessageId": (
                                    response.get("MessageId")
                                    if isinstance(response, dict)
                                    else None
                                ),
                                "TopicArn": pub_kwargs.get("TopicArn"),
                                "Subject": pub_kwargs.get("Subject"),
                                "Message": pub_kwargs.get("Message"),
                            }
                        )
                        return response

                    setattr(_wrapped_publish, "_fog_sim_wrapped", _WRAPPER_SENTINEL)
                    wrapped_publish_originals.append((client, real_publish))
                    client.publish = _wrapped_publish
            return client

        boto3.client = _wrapped_boto3_client

        results: list[dict[str, Any]] = []
        total_stages = len(SIMULATION_STAGES)

        for idx, stage_spec in enumerate(SIMULATION_STAGES):
            stage_alerts.clear()
            event = _build_api_gateway_event(stage_spec["payload"])
            response = handler.lambda_handler(event, None)

            status_code = response.get("statusCode") if isinstance(response, dict) else None
            raw_body = response.get("body") if isinstance(response, dict) else None
            if status_code != 200:
                raise RuntimeError(
                    f"Stage {stage_spec['stage']} failed with statusCode={status_code}: {raw_body}"
                )

            parsed_body = (
                json.loads(raw_body) if isinstance(raw_body, str) else raw_body
            )
            captured_alerts = list(stage_alerts)
            _print_stage_summary(
                stage_spec["stage"],
                stage_spec["title"],
                parsed_body,
                captured_alerts,
            )

            results.append(
                {
                    **parsed_body,
                    "stage": stage_spec["stage"],
                    "title": stage_spec["title"],
                    "payload": copy.deepcopy(stage_spec["payload"]),
                    "statusCode": status_code,
                    "result": parsed_body,
                    "alerts": captured_alerts,
                }
            )

            if idx < total_stages - 1 and pause_seconds > 0:
                time.sleep(pause_seconds)

        print("\n" + "=" * 72)
        print("Simulation complete.")
        print("=" * 72)
        return results
    finally:
        for client, real_publish in wrapped_publish_originals:
            client.publish = real_publish
        boto3.client = original_boto3_client
        for key, original_value in saved_env.items():
            if original_value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = original_value


def main() -> int:
    run_simulation()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
