from __future__ import annotations

from collections.abc import Mapping, Sequence
import copy
import os
from typing import Any

import boto3
from botocore.exceptions import ClientError

DEFAULT_ENDPOINT_URL = "http://localhost:4566"
DEFAULT_REGION = "ap-south-1"

TRIPS_TABLE_NAME = "TripsTable"
STATIONS_TABLE_NAME = "StationsTable"
FOG_ALERTS_TOPIC_NAME = "FogAlertsTopic"

STATION_SEEDS: list[dict[str, Any]] = [
    {
        "stationCode": "NDLS",
        "stationName": "New Delhi",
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
        ],
    },
    {
        "stationCode": "CNB",
        "stationName": "Kanpur Central",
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
        ],
    },
    {
        "stationCode": "HWH",
        "stationName": "Howrah Junction",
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
        ],
    },
    {
        "stationCode": "MAS",
        "stationName": "MGR Chennai Central",
        "transferMatrix": {
            "1-5": 7,
            "2-4": 5,
            "3-8": 9,
            "6-10": 8,
        },
        "fallbacks": [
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
    dynamodb, sns = create_clients(endpoint_url, region_name)

    trips_created = ensure_table(dynamodb, TRIPS_TABLE_NAME, "tripId")
    stations_created = ensure_table(dynamodb, STATIONS_TABLE_NAME, "stationCode")
    topic_arn = ensure_topic(sns, FOG_ALERTS_TOPIC_NAME)

    stations_seeded = seed_stations(dynamodb, STATION_SEEDS)
    trips_seeded = seed_trips(dynamodb, TRIP_SEEDS)

    print(f"FogAlertsTopic ARN: {topic_arn}")

    return {
        "endpoint_url": endpoint_url,
        "region_name": region_name,
        "topic_arn": topic_arn,
        "tables_created": {
            TRIPS_TABLE_NAME: trips_created,
            STATIONS_TABLE_NAME: stations_created,
        },
        "stations_seeded": stations_seeded,
        "trips_seeded": trips_seeded,
    }


def main() -> int:
    bootstrap()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
