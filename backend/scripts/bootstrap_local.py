from __future__ import annotations

from collections.abc import Mapping, Sequence
import copy
from decimal import Decimal
import json
import os
from pathlib import Path
from typing import Any

import boto3
from botocore.exceptions import ClientError

DEFAULT_ENDPOINT_URL = "http://localhost:4566"
DEFAULT_REGION = "ap-south-1"

TRIPS_TABLE_NAME = "TripsTable"
STATIONS_TABLE_NAME = "StationsTable"
FOG_ALERTS_TOPIC_NAME = "FogAlertsTopic"
DEFAULT_SECRET_NAME = "fog-mode/dev/credentials"
DEFAULT_OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast"

STATION_SEEDS: list[dict[str, Any]] = [
    {
        "stationCode": "NDLS",
        "stationName": "New Delhi",
        "lat": Decimal("28.6429"),
        "lon": Decimal("77.2191"),
        "transferMatrix": {
            "1-16": 15,
            "2-3": 3,
            "4-9": 9,
            "1-12": 8,
            "1-2": 4,
            "12-16": 6,
        },
        "fallbacks": [
            {
                "trainNo": "12418",
                "name": "Prayagraj Exp",
                "departure": "03:15",
                "platform": 4,
            },
            {
                "trainNo": "12556",
                "name": "Gorakhdham Exp",
                "departure": "04:05",
                "platform": 9,
            },
            {
                "trainNo": "12302",
                "name": "Howrah Rajdhani",
                "departure": "05:30",
                "platform": 16,
            },
            {
                "trainNo": "12002",
                "name": "Bhopal Shatabdi",
                "departure": "08:40",
                "platform": 2,
            },
            {
                "trainNo": "12952",
                "name": "Mumbai Rajdhani",
                "departure": "16:55",
                "platform": 3,
            },
            {
                "trainNo": "12420",
                "name": "Gomti Express",
                "departure": "21:20",
                "platform": 9,
            },
        ],
    },
    {
        "stationCode": "CNB",
        "stationName": "Kanpur Central",
        "lat": Decimal("26.4539"),
        "lon": Decimal("80.3510"),
        "transferMatrix": {
            "1-4": 6,
            "1-8": 10,
            "2-5": 7,
            "3-6": 6,
        },
        "fallbacks": [
            {
                "trainNo": "12452",
                "name": "Shram Shakti Exp",
                "departure": "04:30",
                "platform": 4,
            },
            {
                "trainNo": "12310",
                "name": "Rajendra Nagar Rajdhani",
                "departure": "05:15",
                "platform": 8,
            },
            {
                "trainNo": "12424",
                "name": "Dibrugarh Rajdhani",
                "departure": "06:10",
                "platform": 5,
            },
            {
                "trainNo": "22436",
                "name": "Vande Bharat Exp",
                "departure": "10:15",
                "platform": 1,
            },
            {
                "trainNo": "12004",
                "name": "Lucknow Shatabdi",
                "departure": "14:20",
                "platform": 4,
            },
            {
                "trainNo": "12451",
                "name": "Shram Shakti Link",
                "departure": "21:45",
                "platform": 8,
            },
        ],
    },
    {
        "stationCode": "HWH",
        "stationName": "Howrah Junction",
        "lat": Decimal("22.5839"),
        "lon": Decimal("88.3426"),
        "transferMatrix": {
            "1-9": 11,
            "2-6": 7,
            "8-15": 12,
            "3-11": 10,
        },
        "fallbacks": [
            {
                "trainNo": "12321",
                "name": "Kolkata Mail",
                "departure": "04:50",
                "platform": 9,
            },
            {
                "trainNo": "12301",
                "name": "New Delhi Rajdhani",
                "departure": "05:40",
                "platform": 8,
            },
            {
                "trainNo": "12259",
                "name": "Sealdah Duronto",
                "departure": "06:25",
                "platform": 15,
            },
            {
                "trainNo": "12023",
                "name": "Patna Jan Shatabdi",
                "departure": "09:30",
                "platform": 6,
            },
            {
                "trainNo": "22301",
                "name": "Vande Bharat Exp",
                "departure": "14:05",
                "platform": 2,
            },
            {
                "trainNo": "12311",
                "name": "Netaji Express",
                "departure": "21:55",
                "platform": 9,
            },
        ],
    },
    {
        "stationCode": "MAS",
        "stationName": "MGR Chennai Central",
        "lat": Decimal("13.0827"),
        "lon": Decimal("80.2750"),
        "transferMatrix": {
            "1-5": 7,
            "2-4": 5,
            "3-8": 9,
            "6-10": 8,
        },
        "fallbacks": [
            {
                "trainNo": "12621",
                "name": "Tamil Nadu SF Exp",
                "departure": "07:10",
                "platform": 4,
            },
            {
                "trainNo": "12615",
                "name": "Grand Trunk Exp",
                "departure": "09:30",
                "platform": 5,
            },
            {
                "trainNo": "12622",
                "name": "Tamil Nadu Exp",
                "departure": "16:15",
                "platform": 4,
            },
            {
                "trainNo": "12676",
                "name": "Kovai Exp",
                "departure": "17:00",
                "platform": 6,
            },
            {
                "trainNo": "12639",
                "name": "Brindavan Exp",
                "departure": "18:10",
                "platform": 8,
            },
            {
                "trainNo": "12603",
                "name": "Hyderabad SF Exp",
                "departure": "21:20",
                "platform": 2,
            },
            {
                "trainNo": "12674",
                "name": "Cheran SF Exp",
                "departure": "02:35",
                "platform": 3,
            },
        ],
    },
    {
        "stationCode": "AGC",
        "stationName": "Agra Cantt",
        "lat": Decimal("27.1578"),
        "lon": Decimal("77.9901"),
        "transferMatrix": {
            "1-2": 4,
            "1-4": 7,
            "2-5": 8,
            "3-6": 7,
        },
        "fallbacks": [
            {
                "trainNo": "12002",
                "name": "Bhopal Shatabdi",
                "departure": "08:25",
                "platform": 1,
            },
            {
                "trainNo": "12138",
                "name": "Punjab Mail",
                "departure": "08:50",
                "platform": 3,
            },
            {
                "trainNo": "12618",
                "name": "Mangala Lakshadweep",
                "departure": "09:40",
                "platform": 4,
            },
        ],
    },
    {
        "stationCode": "BRC",
        "stationName": "Vadodara Jn",
        "lat": Decimal("22.3106"),
        "lon": Decimal("73.1809"),
        "transferMatrix": {
            "1-3": 5,
            "1-6": 9,
            "2-4": 6,
            "4-7": 7,
        },
        "fallbacks": [
            {
                "trainNo": "12954",
                "name": "August Kranti Rajdhani",
                "departure": "05:15",
                "platform": 4,
            },
            {
                "trainNo": "12952",
                "name": "Mumbai Tejas Rajdhani",
                "departure": "06:05",
                "platform": 2,
            },
            {
                "trainNo": "12926",
                "name": "Paschim Express",
                "departure": "07:20",
                "platform": 6,
            },
        ],
    },
    {
        "stationCode": "GZB",
        "stationName": "Ghaziabad Jn",
        "lat": Decimal("28.6517"),
        "lon": Decimal("77.4285"),
        "transferMatrix": {
            "1-4": 6,
            "2-5": 7,
            "3-6": 6,
            "1-6": 10,
        },
        "fallbacks": [
            {
                "trainNo": "12004",
                "name": "Lucknow Swarna Shatabdi",
                "departure": "06:45",
                "platform": 2,
            },
            {
                "trainNo": "12314",
                "name": "Sealdah Rajdhani",
                "departure": "17:10",
                "platform": 4,
            },
            {
                "trainNo": "12418",
                "name": "Prayagraj Express",
                "departure": "22:55",
                "platform": 5,
            },
        ],
    },
    {
        "stationCode": "PRYJ",
        "stationName": "Prayagraj Jn",
        "lat": Decimal("25.4460"),
        "lon": Decimal("81.8257"),
        "transferMatrix": {
            "1-4": 6,
            "2-6": 8,
            "4-8": 9,
            "1-9": 12,
        },
        "fallbacks": [
            {
                "trainNo": "22416",
                "name": "Vande Bharat Link",
                "departure": "09:45",
                "platform": 6,
            },
            {
                "trainNo": "12302",
                "name": "Howrah Rajdhani",
                "departure": "01:45",
                "platform": 4,
            },
            {
                "trainNo": "12560",
                "name": "Shiv Ganga Exp",
                "departure": "04:15",
                "platform": 2,
            },
            {
                "trainNo": "12417",
                "name": "Prayagraj Link",
                "departure": "13:15",
                "platform": 4,
            },
            {
                "trainNo": "12382",
                "name": "Poorva Express",
                "departure": "17:40",
                "platform": 6,
            },
            {
                "trainNo": "12559",
                "name": "Manduadih SF",
                "departure": "21:20",
                "platform": 8,
            },
        ],
    },
    {
        "stationCode": "LKO",
        "stationName": "Lucknow Charbagh",
        "lat": Decimal("26.8317"),
        "lon": Decimal("80.9218"),
        "transferMatrix": {
            "1-3": 5,
            "2-5": 7,
            "4-7": 8,
            "1-8": 11,
        },
        "fallbacks": [
            {
                "trainNo": "12004",
                "name": "Lucknow Swarna Shatabdi",
                "departure": "12:15",
                "platform": 1,
            },
            {
                "trainNo": "12430",
                "name": "Lucknow AC SF Exp",
                "departure": "06:35",
                "platform": 3,
            },
            {
                "trainNo": "12230",
                "name": "Lucknow Mail",
                "departure": "07:10",
                "platform": 5,
            },
            {
                "trainNo": "12419",
                "name": "Gomti Express",
                "departure": "13:15",
                "platform": 3,
            },
            {
                "trainNo": "12555",
                "name": "Gorakhdham Link",
                "departure": "17:40",
                "platform": 7,
            },
            {
                "trainNo": "12229",
                "name": "Lucknow Mail Night",
                "departure": "21:20",
                "platform": 1,
            },
        ],
    },
]

TRIP_SEEDS: list[dict[str, Any]] = [
    {
        "tripId": "TRIP-101",
        "train1No": "12301",
        "train2No": "12423",
        "stationCode": "NDLS",
        "fromPlatform": 1,
        "toPlatform": 12,
        "estimatedArrival": "02:10",
        "scheduledDeparture": "02:46",
        "mobility": "luggage",
        "recentSpeedsKmh": [62, 58, 55],
        "inFogCorridor": True,
        "currentHourIst": 2,
    },
    {
        "tripId": "TRIP-202",
        "train1No": "12621",
        "train2No": "12675",
        "stationCode": "MAS",
        "fromPlatform": 2,
        "toPlatform": 4,
        "estimatedArrival": "14:15",
        "scheduledDeparture": "15:10",
        "mobility": "standard",
        "recentSpeedsKmh": [78, 82, 80],
        "inFogCorridor": False,
        "currentHourIst": 14,
    },
]


def get_aws_config(env: Mapping[str, str] | None = None) -> tuple[str, str]:
    if env is None:
        env = os.environ
    raw_endpoint = env.get("AWS_ENDPOINT_URL")
    endpoint_url = (
        raw_endpoint.strip()
        if raw_endpoint is not None and raw_endpoint.strip()
        else DEFAULT_ENDPOINT_URL
    )
    raw_region = env.get("AWS_REGION")
    region_name = (
        raw_region.strip()
        if raw_region is not None and raw_region.strip()
        else DEFAULT_REGION
    )
    return endpoint_url, region_name


def create_clients(endpoint_url: str | None, region_name: str) -> tuple[Any, Any]:
    client_kwargs: dict[str, Any] = {"region_name": region_name}
    if endpoint_url and endpoint_url.strip():
        client_kwargs["endpoint_url"] = endpoint_url.strip()
        client_kwargs["aws_access_key_id"] = "test"
        client_kwargs["aws_secret_access_key"] = "test"
    dynamodb = boto3.resource("dynamodb", **client_kwargs)
    sns = boto3.client("sns", **client_kwargs)
    return dynamodb, sns


def create_secrets_client(endpoint_url: str | None, region_name: str) -> Any:
    client_kwargs: dict[str, Any] = {"region_name": region_name}
    if endpoint_url and endpoint_url.strip():
        client_kwargs["endpoint_url"] = endpoint_url.strip()
        client_kwargs["aws_access_key_id"] = "test"
        client_kwargs["aws_secret_access_key"] = "test"
    return boto3.client("secretsmanager", **client_kwargs)


def build_dev_secret_payload(
    endpoint_url: str,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    source = os.environ if env is None else env
    auth_token = (source.get("LOCALSTACK_AUTH_TOKEN") or "").strip()
    rail_api_key = (source.get("RAIL_API_KEY") or "").strip()
    rail_api_url = (source.get("RAIL_API_URL") or "").strip()
    open_meteo_api_key = (source.get("OPEN_METEO_API_KEY") or "").strip()
    weather_endpoint = (
        source.get("EXTERNAL_WEATHER_ENDPOINT") or ""
    ).strip() or DEFAULT_OPEN_METEO_ENDPOINT
    return {
        "RAIL_API_KEY": rail_api_key,
        "RAIL_API_URL": rail_api_url,
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": open_meteo_api_key,
        "EXTERNAL_WEATHER_ENDPOINT": weather_endpoint,
        "ENABLE_LIVE_WEATHER": True,
        "LOCALSTACK_ENDPOINT": endpoint_url,
        "LOCALSTACK_AUTH_TOKEN": auth_token,
    }


def ensure_secret(
    secrets_client: Any,
    secret_name: str,
    secret_payload: Mapping[str, Any],
) -> bool:
    secret_string = json.dumps(dict(secret_payload))
    try:
        secrets_client.create_secret(Name=secret_name, SecretString=secret_string)
        return True
    except ClientError as exc:
        error_code = exc.response.get("Error", {}).get("Code")
        if error_code == "ResourceExistsException":
            secrets_client.put_secret_value(
                SecretId=secret_name,
                SecretString=secret_string,
            )
            return False
        raise


def ensure_table(dynamodb_resource: Any, table_name: str, partition_key: str) -> bool:
    try:
        table = dynamodb_resource.create_table(
            TableName=table_name,
            KeySchema=[{"AttributeName": partition_key, "KeyType": "HASH"}],
            AttributeDefinitions=[
                {"AttributeName": partition_key, "AttributeType": "S"}
            ],
            BillingMode="PAY_PER_REQUEST",
        )
    except ClientError as exc:
        error_code = exc.response.get("Error", {}).get("Code")
        if error_code == "ResourceInUseException":
            dynamodb_resource.Table(table_name).wait_until_exists()
            return False
        raise
    table.wait_until_exists()
    return True


def ensure_topic(
    sns_client: Any, topic_name: str = FOG_ALERTS_TOPIC_NAME
) -> str:
    response = sns_client.create_topic(Name=topic_name)
    return str(response["TopicArn"])


def seed_stations(
    dynamodb_resource: Any,
    stations: Sequence[dict[str, Any]] = STATION_SEEDS,
) -> int:
    table = dynamodb_resource.Table(STATIONS_TABLE_NAME)
    count = 0
    for station in stations:
        table.put_item(Item=copy.deepcopy(station))
        count += 1
    return count


def seed_trips(
    dynamodb_resource: Any,
    trips: Sequence[dict[str, Any]] = TRIP_SEEDS,
) -> int:
    table = dynamodb_resource.Table(TRIPS_TABLE_NAME)
    count = 0
    for trip in trips:
        table.put_item(Item=copy.deepcopy(trip))
        count += 1
    return count


def bootstrap(env: Mapping[str, str] | None = None) -> dict[str, Any]:
    endpoint_url, region_name = get_aws_config(env)
    source = os.environ if env is None else env
    raw_secret_name = source.get("SECRET_NAME")
    secret_name = (
        raw_secret_name.strip()
        if raw_secret_name is not None and raw_secret_name.strip()
        else DEFAULT_SECRET_NAME
    )

    dynamodb, sns = create_clients(endpoint_url, region_name)
    secrets_client = create_secrets_client(endpoint_url, region_name)

    trips_created = ensure_table(dynamodb, TRIPS_TABLE_NAME, "tripId")
    stations_created = ensure_table(dynamodb, STATIONS_TABLE_NAME, "stationCode")
    topic_arn = ensure_topic(sns, FOG_ALERTS_TOPIC_NAME)
    secret_payload = build_dev_secret_payload(endpoint_url, source)
    secret_created = ensure_secret(secrets_client, secret_name, secret_payload)

    stations_seeded = seed_stations(dynamodb, STATION_SEEDS)
    trips_seeded = seed_trips(dynamodb, TRIP_SEEDS)

    print(f"FogAlertsTopic ARN: {topic_arn}")
    print(f"Secrets Manager Secret: {secret_name}")

    return {
        "endpoint_url": endpoint_url,
        "region_name": region_name,
        "topic_arn": topic_arn,
        "secret_name": secret_name,
        "secret_created": secret_created,
        "tables_created": {
            TRIPS_TABLE_NAME: trips_created,
            STATIONS_TABLE_NAME: stations_created,
        },
        "stations_seeded": stations_seeded,
        "trips_seeded": trips_seeded,
    }


def _load_localstack_auth_token_from_dotenv(dotenv_path: Path | None = None) -> None:
    if os.environ.get("LOCALSTACK_AUTH_TOKEN", "").strip():
        return
    target = dotenv_path or (Path(__file__).resolve().parents[1] / ".env")
    if not target.is_file():
        return
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        if key.strip() == "LOCALSTACK_AUTH_TOKEN":
            cleaned = val.strip().strip('"').strip("'")
            if cleaned:
                os.environ["LOCALSTACK_AUTH_TOKEN"] = cleaned
            return


def main() -> int:
    _load_localstack_auth_token_from_dotenv()
    bootstrap()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
