from __future__ import annotations

import ast
import copy
from decimal import Decimal
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError
import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine.engine import evaluate_connection  # noqa: E402
from scripts import bootstrap_local  # noqa: E402

BOOTSTRAP_SCRIPT_PATH = ROOT_DIR / "scripts" / "bootstrap_local.py"
_HHMM_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


def _normalize_dynamodb_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, list):
        return [_normalize_dynamodb_value(item) for item in value]
    if isinstance(value, dict):
        return {k: _normalize_dynamodb_value(v) for k, v in value.items()}
    return value


class _FakeTable:
    def __init__(self, store: dict[str, Any], table_name: str) -> None:
        self._store = store
        self.table_name = table_name
        self._serializer = TypeSerializer()

    def wait_until_exists(self) -> None:
        self._store["wait_calls"].append(self.table_name)

    def put_item(self, Item: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
        # Validate native Python -> DynamoDB attribute serialization (e.g., rejects raw float)
        for val in Item.values():
            self._serializer.serialize(val)
        key_attr = self._store["tables"][self.table_name]["key_attr"]
        item_copy = copy.deepcopy(Item)
        self._store["items"][self.table_name][item_copy[key_attr]] = item_copy
        self._store["put_calls"].append((self.table_name, item_copy[key_attr], kwargs))
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}


class _FakeDynamoDBResource:
    def __init__(self) -> None:
        self.store: dict[str, Any] = {
            "tables": {},
            "items": {},
            "wait_calls": [],
            "put_calls": [],
        }

    def create_table(
        self,
        *,
        TableName: str,
        KeySchema: list[dict[str, str]],
        AttributeDefinitions: list[dict[str, str]],
        BillingMode: str,
    ) -> _FakeTable:
        if TableName in self.store["tables"]:
            raise ClientError(
                {
                    "Error": {
                        "Code": "ResourceInUseException",
                        "Message": f"Table already exists: {TableName}",
                    }
                },
                "CreateTable",
            )
        key_attr = KeySchema[0]["AttributeName"]
        self.store["tables"][TableName] = {
            "KeySchema": copy.deepcopy(KeySchema),
            "AttributeDefinitions": copy.deepcopy(AttributeDefinitions),
            "BillingMode": BillingMode,
            "key_attr": key_attr,
        }
        self.store["items"][TableName] = {}
        return _FakeTable(self.store, TableName)

    def Table(self, table_name: str) -> _FakeTable:
        return _FakeTable(self.store, table_name)


class _FakeSNSClient:
    def __init__(self, region_name: str = "ap-south-1") -> None:
        self.region_name = region_name
        self.topics: dict[str, str] = {}
        self.create_topic_calls: list[str] = []

    def create_topic(self, *, Name: str) -> dict[str, str]:
        self.create_topic_calls.append(Name)
        arn = self.topics.setdefault(
            Name, f"arn:aws:sns:{self.region_name}:000000000000:{Name}"
        )
        return {"TopicArn": arn}


class _FakeSecretsManagerClient:
    def __init__(self) -> None:
        self.secrets: dict[str, str] = {}
        self.create_calls: list[str] = []
        self.put_calls: list[str] = []

    def create_secret(self, *, Name: str, SecretString: str) -> dict[str, str]:
        if Name in self.secrets:
            raise ClientError(
                {
                    "Error": {
                        "Code": "ResourceExistsException",
                        "Message": f"Secret {Name} already exists",
                    }
                },
                "CreateSecret",
            )
        self.create_calls.append(Name)
        self.secrets[Name] = SecretString
        return {"Name": Name}

    def put_secret_value(self, *, SecretId: str, SecretString: str) -> dict[str, str]:
        self.put_calls.append(SecretId)
        self.secrets[SecretId] = SecretString
        return {"Name": SecretId}

    def get_secret_value(self, *, SecretId: str) -> dict[str, str]:
        if SecretId not in self.secrets:
            raise ClientError(
                {"Error": {"Code": "ResourceNotFoundException", "Message": "Not found"}},
                "GetSecretValue",
            )
        return {"SecretString": self.secrets[SecretId]}


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({}, ("http://localhost:4566", "ap-south-1")),
        ({"AWS_ENDPOINT_URL": "", "AWS_REGION": ""}, ("http://localhost:4566", "ap-south-1")),
        ({"AWS_ENDPOINT_URL": "   ", "AWS_REGION": "\t\n"}, ("http://localhost:4566", "ap-south-1")),
        (
            {"AWS_ENDPOINT_URL": "  http://127.0.0.1:4566  ", "AWS_REGION": " ap-south-1 "},
            ("http://127.0.0.1:4566", "ap-south-1"),
        ),
        (
            {"AWS_ENDPOINT_URL": "http://localstack:4566", "AWS_REGION": "us-east-1"},
            ("http://localstack:4566", "us-east-1"),
        ),
    ],
)
def test_get_aws_config_defaults_and_overrides(
    env: dict[str, str], expected: tuple[str, str]
) -> None:
    assert bootstrap_local.get_aws_config(env) == expected


def test_get_aws_config_uses_os_environ_when_env_is_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("AWS_ENDPOINT_URL", raising=False)
    monkeypatch.delenv("AWS_REGION", raising=False)
    assert bootstrap_local.get_aws_config(None) == ("http://localhost:4566", "ap-south-1")

    monkeypatch.setenv("AWS_ENDPOINT_URL", "http://custom:4566")
    monkeypatch.setenv("AWS_REGION", "eu-west-1")
    assert bootstrap_local.get_aws_config(None) == ("http://custom:4566", "eu-west-1")


@pytest.mark.parametrize(
    ("endpoint_url", "expected_endpoint"),
    [
        ("http://localhost:4566", "http://localhost:4566"),
        ("  http://localstack:4566  ", "http://localstack:4566"),
    ],
)
def test_create_clients_with_endpoint_passes_dummy_credentials(
    monkeypatch: pytest.MonkeyPatch,
    endpoint_url: str,
    expected_endpoint: str,
) -> None:
    resource_mock = MagicMock(return_value="ddb_resource")
    client_mock = MagicMock(return_value="sns_client")
    monkeypatch.setattr(bootstrap_local.boto3, "resource", resource_mock)
    monkeypatch.setattr(bootstrap_local.boto3, "client", client_mock)

    ddb, sns = bootstrap_local.create_clients(endpoint_url, "ap-south-1")

    assert ddb == "ddb_resource"
    assert sns == "sns_client"
    expected_kwargs = {
        "region_name": "ap-south-1",
        "endpoint_url": expected_endpoint,
        "aws_access_key_id": "test",
        "aws_secret_access_key": "test",
    }
    resource_mock.assert_called_once_with("dynamodb", **expected_kwargs)
    client_mock.assert_called_once_with("sns", **expected_kwargs)


@pytest.mark.parametrize("blank_endpoint", [None, "", "   "])
def test_create_clients_without_endpoint_omits_endpoint_and_dummy_credentials(
    monkeypatch: pytest.MonkeyPatch,
    blank_endpoint: str | None,
) -> None:
    resource_mock = MagicMock(return_value="ddb_resource")
    client_mock = MagicMock(return_value="sns_client")
    monkeypatch.setattr(bootstrap_local.boto3, "resource", resource_mock)
    monkeypatch.setattr(bootstrap_local.boto3, "client", client_mock)

    ddb, sns = bootstrap_local.create_clients(blank_endpoint, "ap-south-1")

    assert ddb == "ddb_resource"
    assert sns == "sns_client"
    resource_mock.assert_called_once_with("dynamodb", region_name="ap-south-1")
    client_mock.assert_called_once_with("sns", region_name="ap-south-1")


@pytest.mark.parametrize(
    ("table_name", "partition_key"),
    [
        ("TripsTable", "tripId"),
        ("StationsTable", "stationCode"),
    ],
)
def test_ensure_table_creates_pay_per_request_table_and_waits(
    table_name: str, partition_key: str
) -> None:
    fake_table = MagicMock()
    ddb = MagicMock()
    ddb.create_table.return_value = fake_table

    created = bootstrap_local.ensure_table(ddb, table_name, partition_key)

    assert created is True
    ddb.create_table.assert_called_once_with(
        TableName=table_name,
        KeySchema=[{"AttributeName": partition_key, "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": partition_key, "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    fake_table.wait_until_exists.assert_called_once_with()


def test_ensure_table_existing_resource_in_use_waits_and_returns_false() -> None:
    existing_table = MagicMock()
    ddb = MagicMock()
    ddb.create_table.side_effect = ClientError(
        {"Error": {"Code": "ResourceInUseException", "Message": "Table already exists"}},
        "CreateTable",
    )
    ddb.Table.return_value = existing_table

    created = bootstrap_local.ensure_table(ddb, "TripsTable", "tripId")

    assert created is False
    ddb.Table.assert_called_once_with("TripsTable")
    existing_table.wait_until_exists.assert_called_once_with()


@pytest.mark.parametrize("error_code", ["AccessDeniedException", "ValidationException"])
def test_ensure_table_reraises_non_resource_in_use_client_error(error_code: str) -> None:
    ddb = MagicMock()
    ddb.create_table.side_effect = ClientError(
        {"Error": {"Code": error_code, "Message": "Failure"}},
        "CreateTable",
    )

    with pytest.raises(ClientError) as exc_info:
        bootstrap_local.ensure_table(ddb, "TripsTable", "tripId")

    assert exc_info.value.response["Error"]["Code"] == error_code


def test_ensure_topic_creates_and_returns_arn() -> None:
    sns = MagicMock()
    expected_arn = "arn:aws:sns:ap-south-1:000000000000:FogAlertsTopic"
    sns.create_topic.return_value = {"TopicArn": expected_arn}

    arn = bootstrap_local.ensure_topic(sns)

    assert arn == expected_arn
    sns.create_topic.assert_called_once_with(Name="FogAlertsTopic")


def test_create_secrets_client_and_build_dev_secret_payload(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client_mock = MagicMock(return_value="sm_client")
    monkeypatch.setattr(bootstrap_local.boto3, "client", client_mock)

    sm = bootstrap_local.create_secrets_client("http://localhost:4566", "ap-south-1")
    assert sm == "sm_client"
    client_mock.assert_called_once_with(
        "secretsmanager",
        region_name="ap-south-1",
        endpoint_url="http://localhost:4566",
        aws_access_key_id="test",
        aws_secret_access_key="test",
    )

    payload = bootstrap_local.build_dev_secret_payload("http://localhost:4566", {})
    assert payload == {
        "RAIL_API_KEY": "",
        "RAIL_API_URL": "",
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": "",
        "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        "ENABLE_LIVE_WEATHER": True,
        "LOCALSTACK_ENDPOINT": "http://localhost:4566",
        "LOCALSTACK_AUTH_TOKEN": "",
    }


def test_ensure_secret_create_update_and_reraises_unexpected_error() -> None:
    fake_sm = _FakeSecretsManagerClient()
    created = bootstrap_local.ensure_secret(
        fake_sm, "fog-mode/dev/credentials", {"ENABLE_LIVE_WEATHER": True}
    )
    assert created is True
    assert fake_sm.create_calls == ["fog-mode/dev/credentials"]

    updated = bootstrap_local.ensure_secret(
        fake_sm, "fog-mode/dev/credentials", {"ENABLE_LIVE_WEATHER": False}
    )
    assert updated is False
    assert fake_sm.put_calls == ["fog-mode/dev/credentials"]
    assert json.loads(fake_sm.secrets["fog-mode/dev/credentials"]) == {
        "ENABLE_LIVE_WEATHER": False
    }

    bad_sm = MagicMock()
    bad_sm.create_secret.side_effect = ClientError(
        {"Error": {"Code": "AccessDeniedException", "Message": "Denied"}},
        "CreateSecret",
    )
    with pytest.raises(ClientError) as exc_info:
        bootstrap_local.ensure_secret(bad_sm, "fog-mode/dev/credentials", {})
    assert exc_info.value.response["Error"]["Code"] == "AccessDeniedException"


def test_load_localstack_auth_token_from_dotenv_only_when_unset(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    dotenv_file = tmp_path / ".env"
    dotenv_file.write_text('LOCALSTACK_AUTH_TOKEN="ls-test-placeholder"\n', encoding="utf-8")

    monkeypatch.delenv("LOCALSTACK_AUTH_TOKEN", raising=False)
    bootstrap_local._load_localstack_auth_token_from_dotenv(dotenv_file)
    assert os.environ["LOCALSTACK_AUTH_TOKEN"] == "ls-test-placeholder"

    # Existing env var is preserved
    monkeypatch.setenv("LOCALSTACK_AUTH_TOKEN", "already-set")
    bootstrap_local._load_localstack_auth_token_from_dotenv(dotenv_file)
    assert os.environ["LOCALSTACK_AUTH_TOKEN"] == "already-set"


def test_bootstrap_idempotent_rerun_overwrites_seeds_and_prints_topic_arn(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    fake_ddb = _FakeDynamoDBResource()
    fake_sns = _FakeSNSClient(region_name="ap-south-1")
    fake_sm = _FakeSecretsManagerClient()
    monkeypatch.setattr(
        bootstrap_local,
        "create_clients",
        lambda endpoint_url, region_name: (fake_ddb, fake_sns),
    )
    monkeypatch.setattr(
        bootstrap_local,
        "create_secrets_client",
        lambda endpoint_url, region_name: fake_sm,
    )
    monkeypatch.setattr(
        bootstrap_local,
        "_load_localstack_auth_token_from_dotenv",
        lambda *args, **kwargs: None,
    )

    summary_1 = bootstrap_local.bootstrap({})
    out_1 = capsys.readouterr().out

    expected_arn = "arn:aws:sns:ap-south-1:000000000000:FogAlertsTopic"
    assert summary_1 == {
        "endpoint_url": "http://localhost:4566",
        "region_name": "ap-south-1",
        "topic_arn": expected_arn,
        "secret_name": "fog-mode/dev/credentials",
        "secret_created": True,
        "tables_created": {"TripsTable": True, "StationsTable": True},
        "stations_seeded": 9,
        "trips_seeded": 2,
    }
    assert "FogAlertsTopic" in out_1
    assert expected_arn in out_1
    assert "Secrets Manager Secret: fog-mode/dev/credentials" in out_1
    assert json.loads(fake_sm.secrets["fog-mode/dev/credentials"]) == {
        "RAIL_API_KEY": "",
        "RAIL_API_URL": "",
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": "",
        "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        "ENABLE_LIVE_WEATHER": True,
        "LOCALSTACK_ENDPOINT": "http://localhost:4566",
        "LOCALSTACK_AUTH_TOKEN": "",
    }
    assert set(fake_ddb.store["items"]["StationsTable"].keys()) == {
        "NDLS",
        "CNB",
        "HWH",
        "MAS",
        "AGC",
        "BRC",
        "GZB",
        "PRYJ",
        "LKO",
    }
    assert set(fake_ddb.store["items"]["TripsTable"].keys()) == {"TRIP-101", "TRIP-202"}

    # Mutate stored items to verify re-run overwrites back to baseline
    fake_ddb.store["items"]["TripsTable"]["TRIP-101"]["mobility"] = "wheelchair"
    fake_ddb.store["items"]["TripsTable"]["TRIP-101"]["staleKey"] = "must-be-overwritten"
    fake_ddb.store["items"]["StationsTable"]["NDLS"]["transferMatrix"]["1-12"] = 999
    fake_ddb.store["put_calls"].clear()
    fake_ddb.store["wait_calls"].clear()

    summary_2 = bootstrap_local.bootstrap({})
    out_2 = capsys.readouterr().out

    assert summary_2 == {
        "endpoint_url": "http://localhost:4566",
        "region_name": "ap-south-1",
        "topic_arn": expected_arn,
        "secret_name": "fog-mode/dev/credentials",
        "secret_created": False,
        "tables_created": {"TripsTable": False, "StationsTable": False},
        "stations_seeded": 9,
        "trips_seeded": 2,
    }
    assert "FogAlertsTopic" in out_2
    assert expected_arn in out_2
    assert "Secrets Manager Secret: fog-mode/dev/credentials" in out_2
    assert fake_ddb.store["wait_calls"] == ["TripsTable", "StationsTable"]
    assert len(fake_ddb.store["put_calls"]) == 11
    assert all(kwargs == {} for _, _, kwargs in fake_ddb.store["put_calls"])

    # Verify baseline restoration
    trips_after = fake_ddb.store["items"]["TripsTable"]
    stations_after = fake_ddb.store["items"]["StationsTable"]
    assert trips_after["TRIP-101"]["mobility"] == "luggage"
    assert "staleKey" not in trips_after["TRIP-101"]
    assert stations_after["NDLS"]["transferMatrix"]["1-12"] == 8

    # Verify main() returns 0 cleanly
    exit_code = bootstrap_local.main()
    out_main = capsys.readouterr().out
    assert exit_code == 0
    assert expected_arn in out_main


def test_seed_data_schema_and_evaluate_connection_safe() -> None:
    stations_by_code = {s["stationCode"]: s for s in bootstrap_local.STATION_SEEDS}
    trips_by_id = {t["tripId"]: t for t in bootstrap_local.TRIP_SEEDS}

    assert len(bootstrap_local.STATION_SEEDS) == 9
    assert set(stations_by_code.keys()) == {
        "NDLS",
        "CNB",
        "HWH",
        "MAS",
        "AGC",
        "BRC",
        "GZB",
        "PRYJ",
        "LKO",
    }

    for code, station in stations_by_code.items():
        assert isinstance(station.get("stationName"), str) and station["stationName"].strip()
        assert "lat" in station and "lon" in station
        matrix = station["transferMatrix"]
        assert isinstance(matrix, dict) and len(matrix) > 0
        for pair_key, minutes in matrix.items():
            assert isinstance(pair_key, str) and pair_key.strip()
            assert isinstance(minutes, int) and not isinstance(minutes, bool) and minutes >= 0

        fallbacks = station["fallbacks"]
        assert isinstance(fallbacks, list) and len(fallbacks) >= 3
        for fb in fallbacks:
            assert isinstance(fb["trainNo"], str) and fb["trainNo"].strip()
            assert isinstance(fb["name"], str) and fb["name"].strip()
            assert isinstance(fb["departure"], str) and _HHMM_RE.fullmatch(fb["departure"])
            assert (
                isinstance(fb["platform"], int)
                and not isinstance(fb["platform"], bool)
                and fb["platform"] >= 0
            ), f"Invalid fallback platform for {code}"

    ndls = stations_by_code["NDLS"]
    for key, expected_mins in {"1-16": 15, "2-3": 3, "4-9": 9, "1-12": 8}.items():
        assert ndls["transferMatrix"][key] == expected_mins

    ndls_fallbacks_by_no = {fb["trainNo"]: fb for fb in ndls["fallbacks"]}
    assert "12418" in ndls_fallbacks_by_no and "Prayagraj" in ndls_fallbacks_by_no["12418"]["name"]
    assert "12556" in ndls_fallbacks_by_no and "Gorakhdham" in ndls_fallbacks_by_no["12556"]["name"]
    assert "12302" in ndls_fallbacks_by_no and "Howrah Rajdhani" in ndls_fallbacks_by_no["12302"]["name"]

    assert len(bootstrap_local.TRIP_SEEDS) == 2
    assert set(trips_by_id.keys()) == {"TRIP-101", "TRIP-202"}

    trip_101 = trips_by_id["TRIP-101"]
    assert isinstance(trip_101["train1No"], str) and trip_101["train1No"].strip()
    assert isinstance(trip_101["train2No"], str) and trip_101["train2No"].strip()
    assert trip_101["stationCode"] == "NDLS"
    assert trip_101["fromPlatform"] == 1 and type(trip_101["fromPlatform"]) is int
    assert trip_101["toPlatform"] == 12 and type(trip_101["toPlatform"]) is int
    assert trip_101["estimatedArrival"] == "02:10"
    assert trip_101["scheduledDeparture"] == "02:46"
    assert trip_101["mobility"] == "luggage"
    assert trip_101["recentSpeedsKmh"] == [62, 58, 55]
    assert all(type(s) is int for s in trip_101["recentSpeedsKmh"])
    assert trip_101["inFogCorridor"] is True
    assert trip_101["currentHourIst"] == 2 and type(trip_101["currentHourIst"]) is int

    trip_202 = trips_by_id["TRIP-202"]
    assert isinstance(trip_202["train1No"], str) and trip_202["train1No"].strip()
    assert isinstance(trip_202["train2No"], str) and trip_202["train2No"].strip()
    assert trip_202["stationCode"] == "MAS"
    assert trip_202["fromPlatform"] == 2 and type(trip_202["fromPlatform"]) is int
    assert trip_202["toPlatform"] == 4 and type(trip_202["toPlatform"]) is int
    assert trip_202["estimatedArrival"] == "14:15"
    assert trip_202["scheduledDeparture"] == "15:10"
    assert trip_202["mobility"] == "standard"
    assert trip_202["recentSpeedsKmh"] == [78, 82, 80]
    assert all(type(s) is int for s in trip_202["recentSpeedsKmh"])
    assert trip_202["inFogCorridor"] is False
    assert trip_202["currentHourIst"] == 14 and type(trip_202["currentHourIst"]) is int

    res_101 = evaluate_connection(trip_101, ndls)
    assert res_101["status"] == "SAFE"
    assert res_101["effectiveBufferMins"] == 26
    assert res_101["fallback"] is None

    mas = stations_by_code["MAS"]
    res_202 = evaluate_connection(trip_202, mas)
    assert res_202["status"] == "SAFE"
    assert res_202["effectiveBufferMins"] >= 25
    assert res_202["fallback"] is None


def test_bootstrap_script_uses_only_stdlib_and_boto3_botocore() -> None:
    tree = ast.parse(BOOTSTRAP_SCRIPT_PATH.read_text(encoding="utf-8"))
    allowed_roots = set(sys.stdlib_module_names) | {"boto3", "botocore"}
    imported_roots: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imported_roots.add(node.module.split(".")[0])

    disallowed = imported_roots - allowed_roots
    assert disallowed == set(), f"Disallowed third-party imports found: {sorted(disallowed)}"


@pytest.mark.skipif(
    os.environ.get("RUN_LOCALSTACK_TESTS") != "1",
    reason="Set RUN_LOCALSTACK_TESTS=1 to run live LocalStack integration tests",
)
def test_live_localstack_idempotent_bootstrap_and_engine_eval() -> None:
    env = os.environ.copy()
    endpoint_url, region_name = bootstrap_local.get_aws_config(env)

    for _ in range(2):
        proc = subprocess.run(
            [sys.executable, str(BOOTSTRAP_SCRIPT_PATH)],
            cwd=str(ROOT_DIR),
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, proc.stderr
        assert "FogAlertsTopic" in proc.stdout
        assert "arn:aws:sns:" in proc.stdout
        assert "Secrets Manager Secret: fog-mode/dev/credentials" in proc.stdout

    ddb, sns = bootstrap_local.create_clients(endpoint_url, region_name)
    sm = bootstrap_local.create_secrets_client(endpoint_url, region_name)
    secret_resp = sm.get_secret_value(SecretId="fog-mode/dev/credentials")
    parsed_secret = json.loads(secret_resp["SecretString"])
    assert parsed_secret["EXTERNAL_WEATHER_ENDPOINT"] == "https://api.open-meteo.com/v1/forecast"
    assert parsed_secret["ENABLE_LIVE_WEATHER"] is True
    trips_table = ddb.Table("TripsTable")
    stations_table = ddb.Table("StationsTable")

    assert trips_table.table_status == "ACTIVE"
    assert stations_table.table_status == "ACTIVE"

    trip_items = trips_table.scan()["Items"]
    station_items = stations_table.scan()["Items"]
    assert {"TRIP-101", "TRIP-202"}.issubset({item["tripId"] for item in trip_items})
    assert {item["stationCode"] for item in station_items} == {
        "NDLS",
        "CNB",
        "HWH",
        "MAS",
        "AGC",
        "BRC",
        "GZB",
        "PRYJ",
        "LKO",
    }

    topics = sns.list_topics()["Topics"]
    assert any(t["TopicArn"].endswith(":FogAlertsTopic") for t in topics)

    trip_101 = _normalize_dynamodb_value(trips_table.get_item(Key={"tripId": "TRIP-101"})["Item"])
    ndls = _normalize_dynamodb_value(stations_table.get_item(Key={"stationCode": "NDLS"})["Item"])
    trip_202 = _normalize_dynamodb_value(trips_table.get_item(Key={"tripId": "TRIP-202"})["Item"])
    mas = _normalize_dynamodb_value(stations_table.get_item(Key={"stationCode": "MAS"})["Item"])

    assert evaluate_connection(trip_101, ndls)["status"] == "SAFE"
    assert evaluate_connection(trip_202, mas)["status"] == "SAFE"
