from __future__ import annotations

import ast
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from typing import Any

import boto3
from boto3.dynamodb.types import TypeSerializer
import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine import handler, secrets_client  # noqa: E402
from scripts import bootstrap_local, fog_simulator  # noqa: E402

SIMULATOR_PATH = ROOT_DIR / "scripts" / "fog_simulator.py"
BOOTSTRAP_PATH = ROOT_DIR / "scripts" / "bootstrap_local.py"


class _FakeTable:
    def __init__(self, store: dict[str, Any], table_name: str, key_attr: str) -> None:
        self._store = store
        self.table_name = table_name
        self._key_attr = key_attr
        self._serializer = TypeSerializer()

    def get_item(self, Key: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
        key_val = Key[self._key_attr]
        item = self._store["items"][self.table_name].get(key_val)
        return {"Item": copy.deepcopy(item)} if item is not None else {}

    def put_item(self, Item: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
        for val in Item.values():
            self._serializer.serialize(val)
        item_copy = copy.deepcopy(Item)
        key_val = item_copy[self._key_attr]
        self._store["items"][self.table_name][key_val] = item_copy
        self._store["put_calls"].append((self.table_name, key_val, item_copy))
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}


class _FakeDynamoDBResource:
    def __init__(self, trips_table: str = "TripsTable", stations_table: str = "StationsTable") -> None:
        self._key_attrs = {trips_table: "tripId", stations_table: "stationCode"}
        self.store: dict[str, Any] = {
            "items": {trips_table: {}, stations_table: {}},
            "put_calls": [],
        }
        for station in bootstrap_local.STATION_SEEDS:
            self.store["items"][stations_table][station["stationCode"]] = handler.to_dynamodb(
                copy.deepcopy(station)
            )
        for trip in bootstrap_local.TRIP_SEEDS:
            self.store["items"][trips_table][trip["tripId"]] = handler.to_dynamodb(
                copy.deepcopy(trip)
            )

    def Table(self, table_name: str) -> _FakeTable:
        key_attr = self._key_attrs.get(table_name, "tripId")
        return _FakeTable(self.store, table_name, key_attr)


class _FakeSNSClient:
    def __init__(self, region_name: str = "ap-south-1") -> None:
        self.region_name = region_name
        self.published: list[dict[str, Any]] = []
        self.create_topic_calls: list[str] = []

    def create_topic(self, *, Name: str) -> dict[str, str]:
        self.create_topic_calls.append(Name)
        return {"TopicArn": f"arn:aws:sns:{self.region_name}:000000000000:{Name}"}

    def publish(self, **kwargs: Any) -> dict[str, str]:
        msg_id = f"sim-msg-{len(self.published) + 1:04d}"
        entry = {"MessageId": msg_id, **copy.deepcopy(kwargs)}
        self.published.append(entry)
        return {"MessageId": msg_id}


class _FakeSecretsManagerClient:
    def get_secret_value(self, *, SecretId: str) -> dict[str, str]:
        return {
            "SecretString": json.dumps(
                {
                    "RAIL_API_KEY": "",
                    "RAIL_API_URL": "",
                    "USE_LIVE_RAIL_API": False,
                    "OPEN_METEO_API_KEY": "",
                    "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
                    "ENABLE_LIVE_WEATHER": False,
                    "LOCALSTACK_ENDPOINT": "http://localhost:4566",
                    "LOCALSTACK_AUTH_TOKEN": "",
                }
            )
        }


def _patch_boto3_fakes(
    monkeypatch: pytest.MonkeyPatch,
    *,
    trips_table: str = "TripsTable",
    stations_table: str = "StationsTable",
) -> tuple[_FakeDynamoDBResource, _FakeSNSClient, Any]:
    secrets_client.clear_cache()
    fake_ddb = _FakeDynamoDBResource(trips_table=trips_table, stations_table=stations_table)
    fake_sns = _FakeSNSClient()
    fake_sm = _FakeSecretsManagerClient()

    def fake_resource(service_name: str, **kwargs: Any) -> Any:
        assert service_name == "dynamodb"
        return fake_ddb

    def fake_client(service_name: str, **kwargs: Any) -> Any:
        if service_name == "secretsmanager":
            return fake_sm
        assert service_name == "sns"

        class _ClientProxy:
            def create_topic(self, *, Name: str) -> dict[str, str]:
                return fake_sns.create_topic(Name=Name)

            def publish(self, **pub_kwargs: Any) -> dict[str, str]:
                return fake_sns.publish(**pub_kwargs)

        return _ClientProxy()

    monkeypatch.setattr(boto3, "resource", fake_resource)
    monkeypatch.setattr(boto3, "client", fake_client)
    return fake_ddb, fake_sns, fake_client


def _extract_stage_result(stage_entry: dict[str, Any]) -> dict[str, Any]:
    if "status" in stage_entry:
        return stage_entry
    for key in ("result", "evaluation", "response", "body"):
        nested = stage_entry.get(key)
        if isinstance(nested, dict) and "status" in nested:
            return nested
    raise AssertionError(f"Could not locate evaluation result in stage entry: {stage_entry}")


def _extract_stage_alerts(stage_entry: dict[str, Any]) -> list[dict[str, Any]]:
    for key in ("alerts", "sns_alerts", "captured_alerts", "snsAlerts"):
        if key in stage_entry and isinstance(stage_entry[key], list):
            return stage_entry[key]
    return []


def test_fog_simulator_dependency_purity() -> None:
    tree = ast.parse(SIMULATOR_PATH.read_text(encoding="utf-8"))
    allowed_roots = set(sys.stdlib_module_names) | {"boto3", "botocore", "lambdas", "scripts"}
    imported_roots: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imported_roots.add(node.module.split(".")[0])

    disallowed = imported_roots - allowed_roots
    assert disallowed == set(), f"Disallowed imports in fog_simulator.py: {sorted(disallowed)}"


def test_fog_simulator_three_stages_reset_sleep_and_sns_capture(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    fake_ddb, fake_sns, fake_client_fn = _patch_boto3_fakes(
        monkeypatch, trips_table="CustomTrips", stations_table="StationsTable"
    )

    # Dirty TRIP-101 beforehand to prove pre-stage reset wipes stale status & overrides
    fake_ddb.store["items"]["CustomTrips"]["TRIP-101"].update(
        {
            "status": "CRITICAL",
            "estimatedArrival": "02:35",
            "recentSpeedsKmh": [10, 10, 10],
            "updatedAt": "2020-01-01T00:00:00Z",
            "staleOverride": "must-be-cleared",
        }
    )

    # Use blank/whitespace env vars + custom TRIPS_TABLE to verify default resolution & cleanup
    monkeypatch.setenv("AWS_ENDPOINT_URL", "   ")
    monkeypatch.setenv("AWS_REGION", "")
    monkeypatch.setenv("TRIPS_TABLE", "CustomTrips")
    monkeypatch.setenv("STATIONS_TABLE", "  ")
    monkeypatch.setenv("SNS_TOPIC_ARN", "")

    sleep_calls: list[float] = []
    monkeypatch.setattr(time, "sleep", lambda secs: sleep_calls.append(secs))

    stages = fog_simulator.run_simulation()
    out = capsys.readouterr().out

    # Original boto3.client and os.environ must be restored cleanly
    assert boto3.client is fake_client_fn
    assert os.environ["AWS_ENDPOINT_URL"] == "   "
    assert os.environ["AWS_REGION"] == ""
    assert os.environ["TRIPS_TABLE"] == "CustomTrips"
    assert os.environ["STATIONS_TABLE"] == "  "
    assert os.environ["SNS_TOPIC_ARN"] == ""

    # Pre-stage reset cleared staleOverride and put clean seed before Stage 1
    first_put_table, first_put_id, first_put_item = fake_ddb.store["put_calls"][0]
    assert first_put_table == "CustomTrips"
    assert first_put_id == "TRIP-101"
    assert "status" not in first_put_item
    assert "staleOverride" not in first_put_item
    assert "staleOverride" not in fake_ddb.store["items"]["CustomTrips"]["TRIP-101"]

    # 2-second pauses between Stage 1->2 and Stage 2->3
    assert sleep_calls == [2, 2]

    # Verify exact 3-stage progression
    assert len(stages) == 3
    s1 = _extract_stage_result(stages[0])
    s2 = _extract_stage_result(stages[1])
    s3 = _extract_stage_result(stages[2])

    assert s1["status"] == "SAFE"
    assert s1["riskScore"] == 34
    assert s1["rawBufferMins"] == 36
    assert s1["adjustedTransferMins"] == 10
    assert s1["fogVelocityPenaltyMins"] == 0
    assert s1["effectiveBufferMins"] == 26
    assert s1["fallback"] is None
    assert _extract_stage_alerts(stages[0]) == []

    assert s2["status"] == "AT_RISK"
    assert s2["riskScore"] == 75
    assert s2["rawBufferMins"] == 32
    assert s2["adjustedTransferMins"] == 10
    assert s2["fogVelocityPenaltyMins"] == 12
    assert s2["effectiveBufferMins"] == 10
    assert s2["fallback"] is None

    assert s3["status"] == "CRITICAL"
    assert s3["riskScore"] == 95
    assert s3["rawBufferMins"] == 20
    assert s3["adjustedTransferMins"] == 10
    assert s3["fogVelocityPenaltyMins"] == 27
    assert s3["effectiveBufferMins"] == -17
    assert s3["fallback"] == {
        "trainNo": "12418",
        "name": "Prayagraj Exp",
        "departure": "03:15",
        "platform": 4,
        "bufferAfterArrivalMins": 49,
    }

    # Verify SNS publish captured exact MessageId and alert text in Stage 2 & Stage 3
    assert len(fake_sns.published) == 2
    s2_alerts = _extract_stage_alerts(stages[1])
    s3_alerts = _extract_stage_alerts(stages[2])
    if s2_alerts:
        assert s2_alerts[0]["MessageId"] == fake_sns.published[0]["MessageId"]
        assert s2_alerts[0]["Message"] == fake_sns.published[0]["Message"]
    if s3_alerts:
        assert s3_alerts[0]["MessageId"] == fake_sns.published[1]["MessageId"]
        assert s3_alerts[0]["Message"] == fake_sns.published[1]["Message"]

    # Verify all 8 required metrics + SNS MessageId + exact alert text in stdout
    for field_name in (
        "status",
        "riskScore",
        "rawBufferMins",
        "adjustedTransferMins",
        "fogVelocityPenaltyMins",
        "effectiveBufferMins",
        "reasons",
        "fallback",
    ):
        assert field_name in out

    assert "SAFE" in out and "AT_RISK" in out and "CRITICAL" in out
    assert "12418" in out
    for pub in fake_sns.published:
        assert pub["MessageId"] in out
        assert pub["Message"] in out


def test_fog_simulator_main_returns_zero_and_restores_env_on_failure(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    _, fake_sns, fake_client_fn = _patch_boto3_fakes(monkeypatch)
    monkeypatch.delenv("AWS_ENDPOINT_URL", raising=False)
    monkeypatch.delenv("SNS_TOPIC_ARN", raising=False)
    monkeypatch.delenv("SECRET_NAME", raising=False)
    monkeypatch.delenv("USE_LOCALSTACK", raising=False)
    monkeypatch.delenv("LOCALSTACK_ENDPOINT", raising=False)
    monkeypatch.setattr(time, "sleep", lambda _secs: None)

    exit_code = fog_simulator.main()
    out = capsys.readouterr().out
    assert exit_code == 0
    assert "AWS_ENDPOINT_URL" not in os.environ
    assert "SNS_TOPIC_ARN" not in os.environ
    assert "SECRET_NAME" not in os.environ
    assert "USE_LOCALSTACK" not in os.environ
    assert "LOCALSTACK_ENDPOINT" not in os.environ
    assert boto3.client is fake_client_fn
    assert len(fake_sns.published) == 2
    assert "CRITICAL" in out

    # Failure mid-run must still restore boto3.client and os.environ
    def fail_handler(*args: Any, **kwargs: Any) -> dict[str, Any]:
        raise RuntimeError("boom")

    monkeypatch.setattr(handler, "lambda_handler", fail_handler)
    if hasattr(fog_simulator, "lambda_handler"):
        monkeypatch.setattr(fog_simulator, "lambda_handler", fail_handler)
    with pytest.raises(RuntimeError, match="boom"):
        fog_simulator.run_simulation()

    assert boto3.client is fake_client_fn
    assert "AWS_ENDPOINT_URL" not in os.environ
    assert "SNS_TOPIC_ARN" not in os.environ
    assert "SECRET_NAME" not in os.environ
    assert "USE_LOCALSTACK" not in os.environ
    assert "LOCALSTACK_ENDPOINT" not in os.environ


@pytest.mark.skipif(
    os.environ.get("RUN_LOCALSTACK_TESTS") != "1",
    reason="Set RUN_LOCALSTACK_TESTS=1 to run live LocalStack simulator integration tests",
)
def test_live_localstack_bootstrap_and_fog_simulator() -> None:
    env = os.environ.copy()
    boot_proc = subprocess.run(
        [sys.executable, str(BOOTSTRAP_PATH)],
        cwd=str(ROOT_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert boot_proc.returncode == 0, boot_proc.stderr

    sim_proc = subprocess.run(
        [sys.executable, str(SIMULATOR_PATH)],
        cwd=str(ROOT_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert sim_proc.returncode == 0, sim_proc.stderr
    assert "SAFE" in sim_proc.stdout
    assert "AT_RISK" in sim_proc.stdout
    assert "CRITICAL" in sim_proc.stdout
    assert "12418" in sim_proc.stdout
    assert "MessageId" in sim_proc.stdout
