from __future__ import annotations

import ast
import base64
import copy
from datetime import datetime
from decimal import Decimal
import json
import logging
import math
import os
from pathlib import Path
import re
import subprocess
import sys
from typing import Any
from unittest.mock import MagicMock

from boto3.dynamodb.types import TypeSerializer
import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine import handler, live_data, secrets_client  # noqa: E402

HANDLER_PATH = ROOT_DIR / "lambdas" / "risk_engine" / "handler.py"
REQUIREMENTS_PATH = ROOT_DIR / "lambdas" / "risk_engine" / "requirements.txt"

EXPECTED_CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "OPTIONS,GET,POST",
}


class _FakeTable:
    def __init__(self, store: dict[str, Any], table_name: str, key_attr: str, page_size: int = 100) -> None:
        self._store = store
        self.table_name = table_name
        self._key_attr = key_attr
        self._page_size = page_size
        self._serializer = TypeSerializer()

    def get_item(self, Key: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
        self._store["get_calls"].append((self.table_name, copy.deepcopy(Key)))
        key_val = Key[self._key_attr]
        item = self._store["items"][self.table_name].get(key_val)
        if item is None:
            return {}
        return {"Item": copy.deepcopy(item)}

    def put_item(self, Item: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
        # Real DynamoDB rejects raw Python floats via TypeSerializer.
        for val in Item.values():
            self._serializer.serialize(val)
        item_copy = copy.deepcopy(Item)
        key_val = item_copy[self._key_attr]
        self._store["items"][self.table_name][key_val] = item_copy
        self._store["put_calls"].append((self.table_name, key_val, item_copy))
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def scan(self, **kwargs: Any) -> dict[str, Any]:
        self._store["scan_calls"].append((self.table_name, copy.deepcopy(kwargs)))
        all_keys = sorted(self._store["items"][self.table_name].keys())
        start_idx = 0
        if "ExclusiveStartKey" in kwargs and kwargs["ExclusiveStartKey"] is not None:
            start_key = kwargs["ExclusiveStartKey"][self._key_attr]
            if start_key in all_keys:
                start_idx = all_keys.index(start_key) + 1
        end_idx = start_idx + self._page_size
        page_keys = all_keys[start_idx:end_idx]
        items = [copy.deepcopy(self._store["items"][self.table_name][k]) for k in page_keys]
        resp: dict[str, Any] = {"Items": items, "Count": len(items)}
        if end_idx < len(all_keys) and page_keys:
            resp["LastEvaluatedKey"] = {self._key_attr: page_keys[-1]}
        return resp


class _FakeDynamoDBResource:
    def __init__(
        self,
        *,
        trips_table: str = "TripsTable",
        stations_table: str = "StationsTable",
        scan_page_size: int = 100,
    ) -> None:
        self._key_attrs = {trips_table: "tripId", stations_table: "stationCode"}
        self._scan_page_size = scan_page_size
        self.store: dict[str, Any] = {
            "items": {trips_table: {}, stations_table: {}},
            "get_calls": [],
            "put_calls": [],
            "scan_calls": [],
        }

    def seed_trip(self, item: dict[str, Any], table_name: str = "TripsTable") -> None:
        self.store["items"][table_name][item["tripId"]] = handler.to_dynamodb(copy.deepcopy(item))

    def seed_station(self, item: dict[str, Any], table_name: str = "StationsTable") -> None:
        self.store["items"][table_name][item["stationCode"]] = handler.to_dynamodb(copy.deepcopy(item))

    def Table(self, table_name: str) -> _FakeTable:
        key_attr = self._key_attrs.get(table_name, "tripId")
        return _FakeTable(self.store, table_name, key_attr, page_size=self._scan_page_size)


class _FakeSNSClient:
    def __init__(self, fail_on_call: Exception | None = None) -> None:
        self.published: list[dict[str, Any]] = []
        self.fail_on_call = fail_on_call

    def publish(self, **kwargs: Any) -> dict[str, str]:
        if self.fail_on_call is not None:
            raise self.fail_on_call
        msg_id = f"msg-{len(self.published) + 1:04d}"
        self.published.append(copy.deepcopy(kwargs))
        return {"MessageId": msg_id}


def _sample_station_ndls() -> dict[str, Any]:
    return {
        "stationCode": "NDLS",
        "stationName": "New Delhi",
        "transferMatrix": {"1-12": 8, "1-16": 15, "2-3": 3},
        "fallbacks": [
            {"trainNo": "12418", "name": "Prayagraj Exp", "departure": "03:15", "platform": 4},
            {"trainNo": "12556", "name": "Gorakhdham Exp", "departure": "04:05", "platform": 9},
        ],
    }


def _sample_trip_101(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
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
    }
    base.update(overrides)
    return base


def _sample_secrets(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "RAIL_API_KEY": "",
        "RAIL_API_URL": "",
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": "",
        "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        "ENABLE_LIVE_WEATHER": False,
        "LOCALSTACK_ENDPOINT": "",
        "LOCALSTACK_AUTH_TOKEN": "",
    }
    base.update(overrides)
    return base


def _setup_env_and_fakes(
    monkeypatch: pytest.MonkeyPatch,
    *,
    topic_arn: str | None = "arn:aws:sns:ap-south-1:000000000000:FogAlertsTopic",
    trips_table: str = "TripsTable",
    stations_table: str = "StationsTable",
    scan_page_size: int = 100,
    sns_error: Exception | None = None,
    secrets_override: dict[str, Any] | None = None,
) -> tuple[_FakeDynamoDBResource, _FakeSNSClient]:
    secrets_client.clear_cache()
    fake_ddb = _FakeDynamoDBResource(
        trips_table=trips_table,
        stations_table=stations_table,
        scan_page_size=scan_page_size,
    )
    fake_sns = _FakeSNSClient(fail_on_call=sns_error)

    monkeypatch.setenv("AWS_REGION", "ap-south-1")
    monkeypatch.setenv("TRIPS_TABLE", trips_table)
    monkeypatch.setenv("STATIONS_TABLE", stations_table)
    monkeypatch.setenv("SECRET_NAME", "fog-mode/test/credentials")
    if topic_arn is None:
        monkeypatch.delenv("SNS_TOPIC_ARN", raising=False)
    else:
        monkeypatch.setenv("SNS_TOPIC_ARN", topic_arn)

    loaded_secrets = _sample_secrets(**(secrets_override or {}))
    monkeypatch.setattr(handler, "get_secrets", lambda *args, **kwargs: dict(loaded_secrets))
    monkeypatch.setattr(live_data, "get_secrets", lambda *args, **kwargs: dict(loaded_secrets))
    monkeypatch.setattr(secrets_client, "get_secrets", lambda *args, **kwargs: dict(loaded_secrets))
    monkeypatch.setattr(handler, "create_clients", lambda endpoint_url, region_name: (fake_ddb, fake_sns))
    return fake_ddb, fake_sns


def _assert_cors_headers(resp: dict[str, Any]) -> None:
    headers = resp.get("headers", {})
    assert headers.get("Access-Control-Allow-Origin") == "*"
    for k, v in EXPECTED_CORS_HEADERS.items():
        assert headers.get(k) == v


def _make_apigw_v1(
    body: Any = None,
    *,
    method: str = "POST",
    path: str = "/evaluate-trip",
    is_base64: bool = False,
) -> dict[str, Any]:
    event: dict[str, Any] = {
        "httpMethod": method,
        "path": path,
        "isBase64Encoded": is_base64,
    }
    if body is not None:
        if isinstance(body, (dict, list)):
            raw = json.dumps(body)
        else:
            raw = body
        if is_base64 and isinstance(raw, str):
            raw = base64.b64encode(raw.encode("utf-8")).decode("ascii")
        event["body"] = raw
    else:
        event["body"] = None
    return event


def _make_apigw_v2(
    body: Any = None,
    *,
    method: str = "POST",
    raw_path: str = "/evaluate-trip",
    is_base64: bool = False,
) -> dict[str, Any]:
    raw_body: Any = None
    if body is not None:
        raw_body = json.dumps(body) if isinstance(body, (dict, list)) else body
        if is_base64 and isinstance(raw_body, str):
            raw_body = base64.b64encode(raw_body.encode("utf-8")).decode("ascii")
    return {
        "version": "2.0",
        "rawPath": raw_path,
        "requestContext": {"http": {"method": method, "path": raw_path}},
        "isBase64Encoded": is_base64,
        "body": raw_body,
    }


# ---------------------------------------------------------------------------
# 1. Dependency Purity, Requirements, and Import Compatibility
# ---------------------------------------------------------------------------


def test_handler_dependency_purity_and_requirements_txt() -> None:
    tree = ast.parse(HANDLER_PATH.read_text(encoding="utf-8"))
    allowed_roots = set(sys.stdlib_module_names) | {"boto3", "botocore", "engine", "live_data", "recovery", "secrets_client", "lambdas"}
    imported_roots: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            if node.level > 0 and node.module in ("engine", "live_data", "recovery", "secrets_client", None):
                continue
            if node.module is not None:
                imported_roots.add(node.module.split(".")[0])

    disallowed = imported_roots - allowed_roots
    assert disallowed == set(), f"Disallowed imports in handler.py: {sorted(disallowed)}"

    req_lines = [
        line.strip()
        for line in REQUIREMENTS_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    assert len(req_lines) <= 1, f"Expected minimal requirements.txt, got: {req_lines}"
    if req_lines:
        assert re.fullmatch(r"boto3([><=!~]=?.*)?", req_lines[0], re.IGNORECASE), (
            f"Unexpected dependency in requirements.txt: {req_lines[0]}"
        )


def test_handler_imports_as_lambda_top_level_module() -> None:
    lambda_dir = ROOT_DIR / "lambdas" / "risk_engine"
    env = os.environ.copy()
    env["PYTHONPATH"] = str(lambda_dir)
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "import sys; from pathlib import Path; "
                f"lambda_dir = str(Path({str(lambda_dir)!r}).resolve()); "
                "sys.path = [lambda_dir] + [p for p in sys.path if p not in ('', str(Path.cwd()))]; "
                "from handler import lambda_handler; assert callable(lambda_handler)"
            ),
        ],
        cwd=str(lambda_dir),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Top-level Lambda import failed: {proc.stderr}"


# ---------------------------------------------------------------------------
# 2. Configuration & Client Construction
# ---------------------------------------------------------------------------


def _norm_config(cfg: dict[str, Any]) -> dict[str, str | None]:
    aliases = {
        "endpoint_url": "AWS_ENDPOINT_URL",
        "aws_endpoint_url": "AWS_ENDPOINT_URL",
        "region_name": "AWS_REGION",
        "aws_region": "AWS_REGION",
        "trips_table": "TRIPS_TABLE",
        "stations_table": "STATIONS_TABLE",
        "sns_topic_arn": "SNS_TOPIC_ARN",
        "secret_name": "SECRET_NAME",
    }
    return {aliases.get(k.lower(), k): v for k, v in cfg.items()}


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        (
            {},
            {
                "AWS_ENDPOINT_URL": None,
                "AWS_REGION": "ap-south-1",
                "TRIPS_TABLE": "TripsTable",
                "STATIONS_TABLE": "StationsTable",
                "SNS_TOPIC_ARN": None,
                "SECRET_NAME": None,
            },
        ),
        (
            {
                "AWS_ENDPOINT_URL": "   ",
                "AWS_REGION": "",
                "TRIPS_TABLE": "\t",
                "STATIONS_TABLE": "  ",
                "SNS_TOPIC_ARN": "",
                "SECRET_NAME": "  ",
            },
            {
                "AWS_ENDPOINT_URL": None,
                "AWS_REGION": "ap-south-1",
                "TRIPS_TABLE": "TripsTable",
                "STATIONS_TABLE": "StationsTable",
                "SNS_TOPIC_ARN": None,
                "SECRET_NAME": None,
            },
        ),
        (
            {
                "AWS_ENDPOINT_URL": "  http://localhost:4566 ",
                "AWS_REGION": " us-west-2 ",
                "TRIPS_TABLE": " CustomTrips ",
                "STATIONS_TABLE": " CustomStations ",
                "SNS_TOPIC_ARN": " arn:aws:sns:us-west-2:123:Topic ",
                "SECRET_NAME": " fog-mode/prod/credentials ",
            },
            {
                "AWS_ENDPOINT_URL": "http://localhost:4566",
                "AWS_REGION": "us-west-2",
                "TRIPS_TABLE": "CustomTrips",
                "STATIONS_TABLE": "CustomStations",
                "SNS_TOPIC_ARN": "arn:aws:sns:us-west-2:123:Topic",
                "SECRET_NAME": "fog-mode/prod/credentials",
            },
        ),
        (
            {
                "USE_LOCALSTACK": "1",
                "SECRET_NAME": "fog-mode/dev/credentials",
            },
            {
                "AWS_ENDPOINT_URL": "http://localhost:4566",
                "AWS_REGION": "ap-south-1",
                "TRIPS_TABLE": "TripsTable",
                "STATIONS_TABLE": "StationsTable",
                "SNS_TOPIC_ARN": None,
                "SECRET_NAME": "fog-mode/dev/credentials",
            },
        ),
        (
            {
                "LOCALSTACK_ENDPOINT": " http://localstack:4566 ",
                "SECRET_NAME": "fog-mode/dev/credentials",
            },
            {
                "AWS_ENDPOINT_URL": "http://localstack:4566",
                "AWS_REGION": "ap-south-1",
                "TRIPS_TABLE": "TripsTable",
                "STATIONS_TABLE": "StationsTable",
                "SNS_TOPIC_ARN": None,
                "SECRET_NAME": "fog-mode/dev/credentials",
            },
        ),
    ],
)
def test_get_config_defaults_and_overrides(
    env: dict[str, str], expected: dict[str, str | None]
) -> None:
    assert _norm_config(handler.get_config(env)) == expected


def test_create_clients_endpoint_vs_real_aws(monkeypatch: pytest.MonkeyPatch) -> None:
    resource_mock = MagicMock(return_value="ddb")
    client_mock = MagicMock(return_value="sns")
    monkeypatch.setattr(handler.boto3, "resource", resource_mock)
    monkeypatch.setattr(handler.boto3, "client", client_mock)
    monkeypatch.delenv("AWS_ACCESS_KEY_ID", raising=False)
    monkeypatch.delenv("AWS_SECRET_ACCESS_KEY", raising=False)

    ddb, sns = handler.create_clients("http://localhost:4566", "ap-south-1")
    assert (ddb, sns) == ("ddb", "sns")
    expected_local_kwargs = {
        "region_name": "ap-south-1",
        "endpoint_url": "http://localhost:4566",
        "aws_access_key_id": "test",
        "aws_secret_access_key": "test",
    }
    resource_mock.assert_called_once_with("dynamodb", **expected_local_kwargs)
    client_mock.assert_called_once_with("sns", **expected_local_kwargs)

    resource_mock.reset_mock()
    client_mock.reset_mock()

    for blank in (None, "", "   "):
        handler.create_clients(blank, "ap-south-1")
        resource_mock.assert_called_with("dynamodb", region_name="ap-south-1")
        client_mock.assert_called_with("sns", region_name="ap-south-1")
        resource_mock.reset_mock()
        client_mock.reset_mock()


# ---------------------------------------------------------------------------
# 3. DynamoDB Decimal <-> int/float Serialization
# ---------------------------------------------------------------------------


def test_from_dynamodb_converts_decimals_nested_and_rejects_non_finite() -> None:
    raw = {
        "whole": Decimal("12"),
        "frac": Decimal("1.3"),
        "nested": [{"a": Decimal("0")}, Decimal("2.5"), True, None, "ok"],
        "tup": (Decimal("3"), Decimal("4.5")),
        "numset": {Decimal("1"), Decimal("2.5")},
    }
    converted = handler.from_dynamodb(raw)
    assert type(converted["whole"]) is int and converted["whole"] == 12
    assert type(converted["frac"]) is float and converted["frac"] == 1.3
    assert type(converted["nested"][0]["a"]) is int
    assert type(converted["nested"][1]) is float
    assert converted["nested"][2] is True
    assert converted["nested"][3] is None
    assert isinstance(converted["tup"], list)
    assert type(converted["tup"][0]) is int and type(converted["tup"][1]) is float
    assert converted["numset"] == {1, 2.5}

    for bad in (Decimal("NaN"), Decimal("Infinity"), Decimal("-Infinity")):
        with pytest.raises(ValueError):
            handler.from_dynamodb(bad)


@pytest.mark.parametrize(
    ("raw_decimal", "expected_type", "expected_value"),
    [
        (Decimal("1e28"), int, 10**28),
        (Decimal("1" + "0" * 37), int, 10**37),
        (Decimal("-1e30"), int, -(10**30)),
        (
            Decimal("12345678901234567890123456789.5"),
            float,
            float(Decimal("12345678901234567890123456789.5")),
        ),
        (Decimal("1e-30"), float, 1e-30),
    ],
)
def test_from_dynamodb_handles_high_precision_decimals(
    raw_decimal: Decimal, expected_type: type, expected_value: int | float
) -> None:
    converted = handler.from_dynamodb({"val": raw_decimal})["val"]
    assert type(converted) is expected_type
    assert converted == expected_value


def test_to_dynamodb_preserves_bool_converts_floats_and_passes_type_serializer() -> None:
    payload = {
        "tripId": "TRIP-101",
        "inFogCorridor": True,
        "active": False,
        "fromPlatform": 1,
        "mobilityMultiplier": 1.3,
        "recentSpeedsKmh": [40.5, 32, 27.25],
        "fallback": None,
        "tup": (1.5, 2),
    }
    ddb_item = handler.to_dynamodb(payload)
    assert type(ddb_item["inFogCorridor"]) is bool and ddb_item["inFogCorridor"] is True
    assert type(ddb_item["active"]) is bool and ddb_item["active"] is False
    assert type(ddb_item["fromPlatform"]) is int
    assert ddb_item["mobilityMultiplier"] == Decimal("1.3")
    assert ddb_item["recentSpeedsKmh"] == [Decimal("40.5"), 32, Decimal("27.25")]
    assert ddb_item["tup"] == [Decimal("1.5"), 2]

    serializer = TypeSerializer()
    for val in ddb_item.values():
        serializer.serialize(val)

    for bad_float in (math.nan, math.inf, -math.inf):
        with pytest.raises(ValueError):
            handler.to_dynamodb({"speed": bad_float})


def test_handler_dynamodb_decimal_round_trip_with_fractional_speeds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, _ = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    resp = handler.lambda_handler(
        _make_apigw_v1(
            {
                "tripId": "TRIP-101",
                "recentSpeedsKmh": [40.5, 32.25, 27.75],
                "estimatedArrival": "02:14",
            }
        ),
        None,
    )
    assert resp["statusCode"] == 200
    _assert_cors_headers(resp)
    body = json.loads(resp["body"])
    assert body["status"] == "AT_RISK"
    assert isinstance(body["effectiveBufferMins"], (int, float))

    stored = fake_ddb.store["items"]["TripsTable"]["TRIP-101"]
    assert stored["recentSpeedsKmh"] == [Decimal("40.5"), Decimal("32.25"), Decimal("27.75")]
    assert type(stored["inFogCorridor"]) is bool


# ---------------------------------------------------------------------------
# 4. API Gateway POST /evaluate-trip (v1, v2, CORS, Errors, Persistence)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("shape", ["v1", "v2"])
def test_apigw_options_preflight_returns_200_with_cors(
    monkeypatch: pytest.MonkeyPatch, shape: str
) -> None:
    _setup_env_and_fakes(monkeypatch)
    event = (
        _make_apigw_v1(method="OPTIONS", path="/evaluate-trip")
        if shape == "v1"
        else _make_apigw_v2(method="OPTIONS", raw_path="/evaluate-trip")
    )
    resp = handler.lambda_handler(event, None)
    assert resp["statusCode"] == 200
    _assert_cors_headers(resp)
    assert resp["body"] == ""


@pytest.mark.parametrize("method", ["GET", "PUT", "DELETE", "PATCH"])
def test_apigw_non_post_returns_405_with_cors(
    monkeypatch: pytest.MonkeyPatch, method: str
) -> None:
    _setup_env_and_fakes(monkeypatch)
    resp = handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}, method=method), None)
    assert resp["statusCode"] == 405
    _assert_cors_headers(resp)
    assert "error" in json.loads(resp["body"])


@pytest.mark.parametrize("bad_path", ["/health", "/evaluate-trip/extra", "/"])
def test_apigw_unknown_route_returns_404_with_cors(
    monkeypatch: pytest.MonkeyPatch, bad_path: str
) -> None:
    _setup_env_and_fakes(monkeypatch)
    resp = handler.lambda_handler(_make_apigw_v2({"tripId": "TRIP-101"}, raw_path=bad_path), None)
    assert resp["statusCode"] == 404
    _assert_cors_headers(resp)
    assert "error" in json.loads(resp["body"])


@pytest.mark.parametrize(
    "event",
    [
        "not-a-dict",
        None,
        {"unexpected": "shape"},
        {"requestContext": None, "rawPath": "/evaluate-trip", "body": "{}"},
        {"requestContext": {"http": None}, "rawPath": "/evaluate-trip", "body": "{}"},
        _make_apigw_v1(None),
        _make_apigw_v1("   "),
        _make_apigw_v1("{invalid-json"),
        _make_apigw_v1("not-valid-base64!!!", is_base64=True),
        _make_apigw_v1(["not", "an", "object"]),
        _make_apigw_v1({"tripId": "   "}),
        _make_apigw_v1({"tripId": 123}),
        _make_apigw_v1({"tripId": "TRIP-101", "forceAlert": "true"}),
    ],
)
def test_apigw_malformed_events_and_bodies_return_400_with_cors(
    monkeypatch: pytest.MonkeyPatch, event: Any
) -> None:
    _setup_env_and_fakes(monkeypatch)
    resp = handler.lambda_handler(event, None)
    assert resp["statusCode"] == 400
    _assert_cors_headers(resp)
    assert "error" in json.loads(resp["body"])


def test_apigw_v2_base64_merge_override_and_persistence(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    payload = {
        "tripId": "TRIP-101",
        "recentSpeedsKmh": [40, 32, 27],
        "estimatedArrival": "02:14",
        "forceAlert": False,
    }
    resp = handler.lambda_handler(
        _make_apigw_v2(payload, raw_path="/prod/evaluate-trip/", is_base64=True),
        None,
    )
    assert resp["statusCode"] == 200
    _assert_cors_headers(resp)

    body = json.loads(resp["body"])
    assert body["tripId"] == "TRIP-101"
    assert body["status"] == "AT_RISK"
    assert body["riskScore"] == 75
    assert body["effectiveBufferMins"] == 10
    assert body["alertSent"] is True
    datetime.fromisoformat(body["updatedAt"])

    persisted = handler.from_dynamodb(fake_ddb.store["items"]["TripsTable"]["TRIP-101"])
    assert persisted["recentSpeedsKmh"] == [40, 32, 27]
    assert persisted["estimatedArrival"] == "02:14"
    assert persisted["train1No"] == "12301"
    assert persisted["status"] == "AT_RISK"
    assert persisted["riskScore"] == 75
    assert persisted["effectiveBufferMins"] == 10
    assert persisted["reasons"] == body["reasons"]
    assert persisted["fallback"] is None
    assert persisted["updatedAt"] == body["updatedAt"]
    assert "forceAlert" not in persisted
    assert len(fake_sns.published) == 1


def test_apigw_full_new_trip_creation_and_persistence(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())

    new_trip = _sample_trip_101(
        tripId="TRIP-NEW-900",
        estimatedArrival="02:26",
        recentSpeedsKmh=[26, 20, 16],
    )
    resp = handler.lambda_handler(_make_apigw_v1(new_trip), None)
    assert resp["statusCode"] == 200
    _assert_cors_headers(resp)

    body = json.loads(resp["body"])
    assert body["tripId"] == "TRIP-NEW-900"
    assert body["status"] == "CRITICAL"
    assert body["fallback"]["trainNo"] == "12418"
    assert body["alertSent"] is True

    persisted = handler.from_dynamodb(fake_ddb.store["items"]["TripsTable"]["TRIP-NEW-900"])
    assert persisted["status"] == "CRITICAL"
    assert persisted["fallback"]["trainNo"] == "12418"
    assert persisted["train1No"] == "12301"
    assert len(fake_sns.published) == 1


def test_apigw_missing_trip_missing_station_and_invalid_override_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, _ = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    # Unknown tripId with only override fields -> 404
    resp_missing_trip = handler.lambda_handler(
        _make_apigw_v1({"tripId": "TRIP-DOES-NOT-EXIST", "mobility": "wheelchair"}),
        None,
    )
    assert resp_missing_trip["statusCode"] == 404
    _assert_cors_headers(resp_missing_trip)

    # Known trip overridden to unknown stationCode -> 404
    resp_missing_station = handler.lambda_handler(
        _make_apigw_v1({"tripId": "TRIP-101", "stationCode": "ZZZZ"}),
        None,
    )
    assert resp_missing_station["statusCode"] == 404
    _assert_cors_headers(resp_missing_station)

    # Engine validation error on override -> 400
    resp_invalid_override = handler.lambda_handler(
        _make_apigw_v1({"tripId": "TRIP-101", "mobility": "jetpack"}),
        None,
    )
    assert resp_invalid_override["statusCode"] == 400
    _assert_cors_headers(resp_invalid_override)

    # Partial new trip (has identity keys, missing required fields) -> 400
    resp_partial_new = handler.lambda_handler(
        _make_apigw_v1(
            {
                "tripId": "TRIP-PARTIAL",
                "train1No": "12301",
                "train2No": "12423",
                "stationCode": "NDLS",
            }
        ),
        None,
    )
    assert resp_partial_new["statusCode"] == 400
    _assert_cors_headers(resp_partial_new)


def test_apigw_unexpected_backend_error_returns_500_with_cors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken_clients(endpoint_url: str | None, region_name: str) -> tuple[Any, Any]:
        raise RuntimeError("DynamoDB connection refused")

    monkeypatch.setattr(handler, "get_secrets", lambda *args, **kwargs: _sample_secrets())
    monkeypatch.setattr(handler, "create_clients", broken_clients)
    resp = handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)
    assert resp["statusCode"] == 500
    _assert_cors_headers(resp)
    assert "error" in json.loads(resp["body"])


# ---------------------------------------------------------------------------
# 5. EventBridge Scheduled Scan
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "eb_event",
    [
        {"source": "fog-mode.scheduler"},
        {"detail-type": "Scheduled Event", "source": "aws.events"},
        {"detail-type": "Scheduled Event"},
    ],
)
def test_eventbridge_paginated_scan_skips_inactive_and_isolates_errors(
    monkeypatch: pytest.MonkeyPatch,
    eb_event: dict[str, Any],
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch, scan_page_size=2)
    fake_ddb.seed_station(_sample_station_ndls())

    # Active trips
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-1"))  # SAFE
    fake_ddb.seed_trip(
        _sample_trip_101(
            tripId="TRIP-2",
            estimatedArrival="02:14",
            recentSpeedsKmh=[40, 32, 27],
        )
    )  # AT_RISK -> alert
    fake_ddb.seed_trip(
        _sample_trip_101(
            tripId="TRIP-3",
            estimatedArrival="02:26",
            recentSpeedsKmh=[26, 20, 16],
        )
    )  # CRITICAL -> alert

    # Inactive trips (must be skipped)
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-INACTIVE-1", active=False))
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-INACTIVE-2", isActive=False))
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-INACTIVE-3", status="INACTIVE"))
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-INACTIVE-4", status=" inactive "))

    # Broken trip (missing station) -> recorded in errors, does not crash scan or update item
    fake_ddb.seed_trip(_sample_trip_101(tripId="TRIP-ERR-STATION", stationCode="UNKNOWN"))

    summary = handler.lambda_handler(eb_event, None)

    assert len(fake_ddb.store["scan_calls"]) >= 2  # pagination exercised
    assert summary["evaluated"] == 3
    assert summary["skipped"] == 4
    assert summary["alertsSent"] == 2
    assert len(summary["errors"]) == 1
    assert summary["errors"][0]["tripId"] == "TRIP-ERR-STATION"

    results_by_id = {r["tripId"]: r for r in summary["results"]}
    assert results_by_id["TRIP-1"]["status"] == "SAFE"
    assert results_by_id["TRIP-1"]["alertSent"] is False
    assert results_by_id["TRIP-2"]["status"] == "AT_RISK"
    assert results_by_id["TRIP-2"]["alertSent"] is True
    assert results_by_id["TRIP-3"]["status"] == "CRITICAL"
    assert results_by_id["TRIP-3"]["alertSent"] is True

    # Verify inactive & errored items were NOT written to TripsTable
    put_trip_ids = {trip_id for _, trip_id, _ in fake_ddb.store["put_calls"]}
    assert put_trip_ids == {"TRIP-1", "TRIP-2", "TRIP-3"}
    assert "status" not in fake_ddb.store["items"]["TripsTable"]["TRIP-ERR-STATION"]
    assert len(fake_sns.published) == 2


def test_eventbridge_sns_failure_isolated_without_partial_persist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(
        _sample_trip_101(
            tripId="TRIP-A",
            estimatedArrival="02:14",
            recentSpeedsKmh=[40, 32, 27],
            status="SAFE",
        )
    )
    fake_ddb.seed_trip(
        _sample_trip_101(
            tripId="TRIP-B",
            estimatedArrival="02:26",
            recentSpeedsKmh=[26, 20, 16],
            status="SAFE",
        )
    )

    real_publish = fake_sns.publish

    def flaky_publish(**kwargs: Any) -> dict[str, str]:
        if "TRIP-A" in kwargs.get("Message", ""):
            raise RuntimeError("SNS publish timeout")
        return real_publish(**kwargs)

    monkeypatch.setattr(fake_sns, "publish", flaky_publish)

    summary = handler.lambda_handler({"source": "fog-mode.scheduler"}, None)

    assert summary["evaluated"] == 1
    assert summary["alertsSent"] == 1
    assert len(summary["errors"]) == 1
    assert summary["errors"][0]["tripId"] == "TRIP-A"
    # TRIP-A must remain SAFE because SNS failed before persistence.
    assert fake_ddb.store["items"]["TripsTable"]["TRIP-A"]["status"] == "SAFE"
    assert fake_ddb.store["items"]["TripsTable"]["TRIP-B"]["status"] == "CRITICAL"


# ---------------------------------------------------------------------------
# 6. SNS Alerting State Machine, Dedup, Ordering, Missing ARN, SMS Content
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("prev_status", "curr_status", "force_alert", "expected"),
    [
        (None, "SAFE", False, False),
        (None, "SAFE", True, False),
        (None, "AT_RISK", False, True),
        (None, "CRITICAL", False, True),
        ("SAFE", "SAFE", False, False),
        ("SAFE", "SAFE", True, False),
        ("SAFE", "AT_RISK", False, True),
        ("SAFE", "CRITICAL", False, True),
        ("AT_RISK", "CRITICAL", False, True),
        ("CRITICAL", "AT_RISK", False, True),
        ("AT_RISK", "SAFE", False, False),
        ("CRITICAL", "SAFE", False, False),
        ("AT_RISK", "AT_RISK", False, False),
        ("AT_RISK", "AT_RISK", True, True),
        ("CRITICAL", "CRITICAL", False, False),
        ("CRITICAL", "CRITICAL", True, True),
    ],
)
def test_should_publish_alert_state_machine(
    prev_status: str | None,
    curr_status: str,
    force_alert: bool,
    expected: bool,
) -> None:
    assert handler.should_publish_alert(prev_status, curr_status, force_alert) is expected


def test_sns_dedup_and_force_alert_end_to_end(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    # 1) Initial SAFE -> no alert
    r1 = json.loads(handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)["body"])
    assert r1["status"] == "SAFE" and r1["alertSent"] is False
    assert len(fake_sns.published) == 0

    # 2) SAFE -> AT_RISK -> alert #1
    r2 = json.loads(
        handler.lambda_handler(
            _make_apigw_v1({"tripId": "TRIP-101", "estimatedArrival": "02:14", "recentSpeedsKmh": [40, 32, 27]}),
            None,
        )["body"]
    )
    assert r2["status"] == "AT_RISK" and r2["alertSent"] is True
    assert len(fake_sns.published) == 1

    # 3) AT_RISK -> AT_RISK (unchanged) -> deduplicated
    r3 = json.loads(handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)["body"])
    assert r3["status"] == "AT_RISK" and r3["alertSent"] is False
    assert len(fake_sns.published) == 1

    # 4) AT_RISK -> AT_RISK with forceAlert=True -> alert #2
    r4 = json.loads(
        handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101", "forceAlert": True}), None)["body"]
    )
    assert r4["status"] == "AT_RISK" and r4["alertSent"] is True
    assert len(fake_sns.published) == 2

    # 5) AT_RISK -> CRITICAL -> alert #3 with fallback train 12418
    r5 = json.loads(
        handler.lambda_handler(
            _make_apigw_v1({"tripId": "TRIP-101", "estimatedArrival": "02:26", "recentSpeedsKmh": [26, 20, 16]}),
            None,
        )["body"]
    )
    assert r5["status"] == "CRITICAL" and r5["alertSent"] is True
    assert len(fake_sns.published) == 3

    crit_msg = fake_sns.published[2]["Message"]
    assert "CRITICAL" in crit_msg
    assert "12301" in crit_msg and "12423" in crit_msg
    assert "NDLS" in crit_msg
    assert "-17" in crit_msg
    assert "12418" in crit_msg and "Prayagraj Exp" in crit_msg and "03:15" in crit_msg and "4" in crit_msg
    assert len(fake_sns.published[2]["Subject"]) <= 100


def test_sns_alert_before_persist_prevents_status_advance_on_publish_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, _ = _setup_env_and_fakes(
        monkeypatch,
        sns_error=RuntimeError("Transient SNS failure"),
    )
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101(status="SAFE"))

    resp = handler.lambda_handler(
        _make_apigw_v1(
            {
                "tripId": "TRIP-101",
                "estimatedArrival": "02:14",
                "recentSpeedsKmh": [40, 32, 27],
            }
        ),
        None,
    )
    assert resp["statusCode"] == 500
    _assert_cors_headers(resp)
    # Crucial: TripsTable must still hold SAFE so a retry will still trigger the alert.
    assert fake_ddb.store["items"]["TripsTable"]["TRIP-101"]["status"] == "SAFE"


@pytest.mark.parametrize("blank_arn", [None, "", "   "])
def test_missing_sns_topic_arn_skips_publish_gracefully(
    monkeypatch: pytest.MonkeyPatch,
    blank_arn: str | None,
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch, topic_arn=blank_arn)
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    resp = handler.lambda_handler(
        _make_apigw_v1(
            {
                "tripId": "TRIP-101",
                "estimatedArrival": "02:26",
                "recentSpeedsKmh": [26, 20, 16],
            }
        ),
        None,
    )
    assert resp["statusCode"] == 200
    _assert_cors_headers(resp)
    body = json.loads(resp["body"])
    assert body["status"] == "CRITICAL"
    assert body["alertSent"] is False
    assert fake_sns.published == []
    assert fake_ddb.store["items"]["TripsTable"]["TRIP-101"]["status"] == "CRITICAL"


def test_critical_without_fallback_message_states_no_fallback_available(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_ddb, fake_sns = _setup_env_and_fakes(monkeypatch)
    station_no_fb = _sample_station_ndls()
    station_no_fb["fallbacks"] = []
    fake_ddb.seed_station(station_no_fb)
    fake_ddb.seed_trip(
        _sample_trip_101(
            estimatedArrival="02:26",
            recentSpeedsKmh=[26, 20, 16],
        )
    )

    resp = handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["status"] == "CRITICAL"
    assert body["fallback"] is None
    assert body["alertSent"] is True

    msg = fake_sns.published[0]["Message"]
    assert "CRITICAL" in msg
    assert "12301" in msg and "12423" in msg
    assert "NDLS" in msg
    assert "No fallback train available" in msg


def test_apigw_get_trips_and_get_stations_return_live_tables(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("USE_LOCALSTACK", raising=False)
    monkeypatch.delenv("LOCALSTACK_ENDPOINT", raising=False)
    monkeypatch.delenv("AWS_ENDPOINT_URL", raising=False)
    fake_ddb, _ = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_trip({**_sample_trip_101(), "tripId": "TRIP-101", "status": "SAFE", "riskScore": 30})
    fake_ddb.seed_trip({**_sample_trip_101(), "tripId": "TRIP-INACTIVE", "active": False})
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_station({**_sample_station_ndls(), "stationCode": "CNB"})

    trips_resp = handler.lambda_handler(_make_apigw_v2(method="GET", raw_path="/trips"), None)
    assert trips_resp["statusCode"] == 200
    _assert_cors_headers(trips_resp)
    trips_body = json.loads(trips_resp["body"])
    assert [t["tripId"] for t in trips_body["trips"]] == ["TRIP-101"]
    assert trips_body["secretsLoaded"] is True
    assert trips_body["secretsSource"] == "aws-secrets-manager"
    assert "RAIL_API_KEY" not in trips_resp["body"]

    monkeypatch.setenv("USE_LOCALSTACK", "1")
    stations_resp = handler.lambda_handler(_make_apigw_v2(method="GET", raw_path="/stations"), None)
    assert stations_resp["statusCode"] == 200
    _assert_cors_headers(stations_resp)
    stations_body = json.loads(stations_resp["body"])
    assert {s["stationCode"] for s in stations_body["stations"]} == {"NDLS", "CNB"}
    assert stations_body["secretsLoaded"] is True
    assert stations_body["secretsSource"] == "localstack-secrets-manager"
    assert "RAIL_API_KEY" not in stations_resp["body"]


def test_apigw_evaluate_trip_reports_secrets_metadata_without_leaking(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("USE_LOCALSTACK", "1")
    fake_ddb, _ = _setup_env_and_fakes(
        monkeypatch,
        secrets_override={
            "RAIL_API_KEY": "super-secret-rail-key",
            "OPEN_METEO_API_KEY": "super-secret-meteo-key",
            "LOCALSTACK_AUTH_TOKEN": "super-secret-ls-token",
        },
    )
    fake_ddb.seed_station(_sample_station_ndls())
    fake_ddb.seed_trip(_sample_trip_101())

    resp = handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["telemetry"]["secretsLoaded"] is True
    assert body["telemetry"]["secretsSource"] == "localstack-secrets-manager"
    for secret_val in (
        "super-secret-rail-key",
        "super-secret-meteo-key",
        "super-secret-ls-token",
    ):
        assert secret_val not in resp["body"]


@pytest.mark.parametrize(
    "event",
    [
        _make_apigw_v2(method="GET", raw_path="/trips"),
        _make_apigw_v2(method="GET", raw_path="/stations"),
        _make_apigw_v1({"tripId": "TRIP-101"}),
    ],
)
def test_apigw_secrets_manager_error_fails_loudly_with_500(
    monkeypatch: pytest.MonkeyPatch,
    event: dict[str, Any],
) -> None:
    _setup_env_and_fakes(monkeypatch)

    def raise_sm_error(*args: Any, **kwargs: Any) -> dict[str, Any]:
        raise handler.SecretsManagerError("Secret 'fog-mode/test' not found")

    monkeypatch.setattr(handler, "get_secrets", raise_sm_error)
    resp = handler.lambda_handler(event, None)
    assert resp["statusCode"] == 500
    _assert_cors_headers(resp)
    body = json.loads(resp["body"])
    assert "Secret" in body["error"]


def test_scheduled_event_secrets_manager_error_logs_and_reraises_before_scan(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.ERROR)
    fake_ddb, _ = _setup_env_and_fakes(monkeypatch)

    def raise_sm_error(*args: Any, **kwargs: Any) -> dict[str, Any]:
        raise handler.SecretsManagerError("Secret 'fog-mode/test' missing")

    monkeypatch.setattr(handler, "get_secrets", raise_sm_error)

    with pytest.raises(handler.SecretsManagerError, match="missing"):
        handler.lambda_handler({"source": "fog-mode.scheduler"}, None)

    assert fake_ddb.store["scan_calls"] == []
    assert any(r.levelno == logging.ERROR for r in caplog.records)


@pytest.mark.parametrize(
    "invalid_secret",
    [
        {"ENABLE_LIVE_WEATHER": True},
        {
            "ENABLE_LIVE_WEATHER": False,
            "USE_LIVE_RAIL_API": True,
            "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        },
    ],
)
def test_scheduled_event_invalid_secret_in_loop_logs_and_reraises(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    invalid_secret: dict[str, Any],
) -> None:
    caplog.set_level(logging.ERROR)
    fake_ddb, _ = _setup_env_and_fakes(monkeypatch)
    fake_ddb.seed_station({**_sample_station_ndls(), "lat": 28.6429, "lon": 77.2191})
    fake_ddb.seed_trip(_sample_trip_101())

    monkeypatch.setattr(handler, "get_secrets", lambda *args, **kwargs: dict(invalid_secret))

    with pytest.raises(handler.SecretsManagerError):
        handler.lambda_handler({"source": "fog-mode.scheduler"}, None)

    assert len(fake_ddb.store["scan_calls"]) == 1
    assert any(r.levelno == logging.ERROR for r in caplog.records)


@pytest.mark.skipif(
    os.environ.get("RUN_LOCALSTACK_TESTS") != "1",
    reason="Set RUN_LOCALSTACK_TESTS=1 to run live LocalStack handler integration tests",
)
def test_live_localstack_handler_get_evaluate_and_missing_secret_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    secrets_client.clear_cache()

    trips_resp = handler.lambda_handler(_make_apigw_v2(method="GET", raw_path="/trips"), None)
    assert trips_resp["statusCode"] == 200
    trips_body = json.loads(trips_resp["body"])
    assert trips_body["secretsLoaded"] is True
    assert trips_body["secretsSource"] == "localstack-secrets-manager"
    assert any(t["tripId"] == "TRIP-101" for t in trips_body["trips"])

    stations_resp = handler.lambda_handler(_make_apigw_v2(method="GET", raw_path="/stations"), None)
    assert stations_resp["statusCode"] == 200
    stations_body = json.loads(stations_resp["body"])
    assert stations_body["secretsLoaded"] is True
    assert len(stations_body["stations"]) == 9

    eval_resp = handler.lambda_handler(_make_apigw_v1({"tripId": "TRIP-101"}), None)
    assert eval_resp["statusCode"] == 200
    eval_body = json.loads(eval_resp["body"])
    assert eval_body["telemetry"]["secretsLoaded"] is True
    assert eval_body["telemetry"]["secretsSource"] == "localstack-secrets-manager"

    # Missing secret must fail loudly with HTTP 500
    monkeypatch.setenv("SECRET_NAME", "fog-mode/does-not-exist/invalid")
    secrets_client.clear_cache()
    fail_resp = handler.lambda_handler(_make_apigw_v2(method="GET", raw_path="/trips"), None)
    assert fail_resp["statusCode"] == 500
