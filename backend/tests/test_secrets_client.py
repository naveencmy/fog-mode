from __future__ import annotations

import ast
import json
import logging
import os
from pathlib import Path
import subprocess
import sys
from typing import Any
from unittest.mock import MagicMock

from botocore.exceptions import BotoCoreError, ClientError
import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine import secrets_client  # noqa: E402

SECRETS_CLIENT_PATH = ROOT_DIR / "lambdas" / "risk_engine" / "secrets_client.py"


@pytest.fixture(autouse=True)
def _clean_secrets_cache() -> None:
    secrets_client.clear_cache()
    yield
    secrets_client.clear_cache()


def _valid_secret_dict(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "RAIL_API_KEY": "",
        "RAIL_API_URL": "",
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": "",
        "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        "ENABLE_LIVE_WEATHER": True,
        "LOCALSTACK_ENDPOINT": "http://localhost:4566",
        "LOCALSTACK_AUTH_TOKEN": "",
    }
    payload.update(overrides)
    return payload


def test_secrets_client_dependency_purity_and_top_level_import() -> None:
    tree = ast.parse(SECRETS_CLIENT_PATH.read_text(encoding="utf-8"))
    allowed_roots = set(sys.stdlib_module_names) | {"boto3", "botocore"}
    imported_roots: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imported_roots.add(node.module.split(".")[0])

    disallowed = imported_roots - allowed_roots
    assert disallowed == set(), f"Disallowed imports in secrets_client.py: {sorted(disallowed)}"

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
                "from secrets_client import get_secrets, SecretsManagerError; "
                "assert callable(get_secrets) and issubclass(SecretsManagerError, RuntimeError)"
            ),
        ],
        cwd=str(lambda_dir),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Top-level secrets_client import failed: {proc.stderr}"


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({}, None),
        ({"LOCALSTACK_ENDPOINT": "  ", "USE_LOCALSTACK": "0", "AWS_ENDPOINT_URL": ""}, None),
        ({"LOCALSTACK_ENDPOINT": " http://localstack:4566 "}, "http://localstack:4566"),
        ({"USE_LOCALSTACK": "1"}, "http://localhost:4566"),
        ({"USE_LOCALSTACK": "TRUE"}, "http://localhost:4566"),
        ({"USE_LOCALSTACK": "yes", "AWS_ENDPOINT_URL": "http://127.0.0.1:4566"}, "http://127.0.0.1:4566"),
        ({"AWS_ENDPOINT_URL": "http://localhost:4566"}, "http://localhost:4566"),
    ],
)
def test_resolve_secrets_endpoint(env: dict[str, str], expected: str | None) -> None:
    assert secrets_client.resolve_secrets_endpoint(env) == expected


def test_create_secrets_client_localstack_vs_iam_auth(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client_mock = MagicMock(return_value="sm-client")
    monkeypatch.setattr(secrets_client.boto3, "client", client_mock)

    res_local = secrets_client.create_secrets_client(
        "http://localhost:4566", "ap-south-1", env={}
    )
    assert res_local == "sm-client"
    client_mock.assert_called_once_with(
        "secretsmanager",
        region_name="ap-south-1",
        endpoint_url="http://localhost:4566",
        aws_access_key_id="test",
        aws_secret_access_key="test",
    )

    client_mock.reset_mock()
    for blank in (None, "", "   "):
        secrets_client.create_secrets_client(blank, "ap-south-1", env={})
        client_mock.assert_called_once_with("secretsmanager", region_name="ap-south-1")
        client_mock.reset_mock()


def test_get_secrets_caches_respects_ttl_clear_cache_and_force_refresh(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    secret_v1 = _valid_secret_dict(OPEN_METEO_API_KEY="placeholder-v1")
    secret_v2 = _valid_secret_dict(OPEN_METEO_API_KEY="placeholder-v2")
    sm_client = MagicMock()
    sm_client.get_secret_value.side_effect = [
        {"SecretString": json.dumps(secret_v1)},
        {"SecretString": json.dumps(secret_v2)},
        {"SecretString": json.dumps(secret_v1)},
    ]
    monkeypatch.setattr(
        secrets_client, "create_secrets_client", lambda *args, **kwargs: sm_client
    )

    clock = {"now": 100.0}
    monkeypatch.setattr(secrets_client.time, "monotonic", lambda: clock["now"])

    env = {"SECRET_NAME": "fog-mode/test/credentials", "SECRETS_CACHE_TTL_SECONDS": "60"}
    first = secrets_client.get_secrets(env=env)
    assert first == secret_v1
    assert sm_client.get_secret_value.call_count == 1

    # Mutating returned dict must not affect cache
    first["OPEN_METEO_API_KEY"] = "mutated-locally"

    clock["now"] = 159.0
    second = secrets_client.get_secrets(env=env)
    assert second["OPEN_METEO_API_KEY"] == "placeholder-v1"
    assert sm_client.get_secret_value.call_count == 1

    # Expired after TTL -> fetches fresh value
    clock["now"] = 160.0
    third = secrets_client.get_secrets(env=env)
    assert third["OPEN_METEO_API_KEY"] == "placeholder-v2"
    assert sm_client.get_secret_value.call_count == 2

    # force_refresh=True bypasses valid cache
    fourth = secrets_client.get_secrets(force_refresh=True, env=env)
    assert fourth["OPEN_METEO_API_KEY"] == "placeholder-v1"
    assert sm_client.get_secret_value.call_count == 3

    # clear_cache() empties cache
    secrets_client.clear_cache()
    assert secrets_client._CACHE == {}


def test_get_secrets_supports_secret_binary_utf8(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    payload = _valid_secret_dict()
    sm_client = MagicMock()
    sm_client.get_secret_value.return_value = {
        "SecretBinary": json.dumps(payload).encode("utf-8")
    }
    monkeypatch.setattr(
        secrets_client, "create_secrets_client", lambda *args, **kwargs: sm_client
    )

    loaded = secrets_client.get_secrets("fog-mode/test/binary", env={})
    assert loaded == payload


def test_get_secrets_missing_secret_name_fails_loudly(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.ERROR)
    with pytest.raises(secrets_client.SecretsManagerError, match="SECRET_NAME"):
        secrets_client.get_secrets(None, env={})
    assert any(r.levelno == logging.ERROR for r in caplog.records)

    caplog.clear()
    with pytest.raises(secrets_client.SecretsManagerError, match="SECRET_NAME"):
        secrets_client.get_secrets("   ", env={"SECRET_NAME": "  "})
    assert any(r.levelno == logging.ERROR for r in caplog.records)


@pytest.mark.parametrize(
    "error_code",
    ["ResourceNotFoundException", "AccessDeniedException"],
)
def test_get_secrets_client_error_fails_loudly_and_logs_error(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    error_code: str,
) -> None:
    caplog.set_level(logging.ERROR)
    sm_client = MagicMock()
    sm_client.get_secret_value.side_effect = ClientError(
        {"Error": {"Code": error_code, "Message": "Denied or missing"}},
        "GetSecretValue",
    )
    monkeypatch.setattr(
        secrets_client, "create_secrets_client", lambda *args, **kwargs: sm_client
    )

    with pytest.raises(secrets_client.SecretsManagerError, match=error_code):
        secrets_client.get_secrets("fog-mode/missing", env={})

    assert any(
        r.levelno == logging.ERROR and error_code in r.getMessage()
        for r in caplog.records
    )


def test_get_secrets_botocore_error_fails_loudly(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.ERROR)
    sm_client = MagicMock()
    sm_client.get_secret_value.side_effect = BotoCoreError()
    monkeypatch.setattr(
        secrets_client, "create_secrets_client", lambda *args, **kwargs: sm_client
    )

    with pytest.raises(secrets_client.SecretsManagerError, match="BotoCoreError"):
        secrets_client.get_secrets("fog-mode/unreachable", env={})
    assert any(r.levelno == logging.ERROR for r in caplog.records)


@pytest.mark.parametrize(
    "response_payload",
    [
        {},
        {"SecretString": ""},
        {"SecretString": "   "},
        {"SecretBinary": b""},
        {"SecretBinary": b"\xff\xfe"},
        {"SecretString": "{invalid-json"},
        {"SecretString": "[]"},
        {"SecretString": '"just-a-string"'},
        {"SecretString": "{}"},
        {"SecretString": json.dumps({"EXTERNAL_WEATHER_ENDPOINT": "ftp://invalid.example"})},
        {"SecretString": json.dumps({"EXTERNAL_WEATHER_ENDPOINT": 123})},
    ],
)
def test_get_secrets_invalid_payloads_fail_loudly_without_leaking_values(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    response_payload: dict[str, Any],
) -> None:
    caplog.set_level(logging.ERROR)
    sm_client = MagicMock()
    sm_client.get_secret_value.return_value = response_payload
    monkeypatch.setattr(
        secrets_client, "create_secrets_client", lambda *args, **kwargs: sm_client
    )

    with pytest.raises(secrets_client.SecretsManagerError):
        secrets_client.get_secrets("fog-mode/bad-payload", env={})

    assert any(r.levelno == logging.ERROR for r in caplog.records)
    combined_logs = "\n".join(r.getMessage() for r in caplog.records)
    assert "ftp://invalid.example" not in combined_logs


@pytest.mark.parametrize("bad_ttl", ["0", "-5", "abc"])
def test_get_secrets_invalid_ttl_env_fails_loudly(
    caplog: pytest.LogCaptureFixture,
    bad_ttl: str,
) -> None:
    caplog.set_level(logging.ERROR)
    with pytest.raises(secrets_client.SecretsManagerError, match="SECRETS_CACHE_TTL_SECONDS"):
        secrets_client.get_secrets(
            "fog-mode/test", env={"SECRETS_CACHE_TTL_SECONDS": bad_ttl}
        )
    assert any(r.levelno == logging.ERROR for r in caplog.records)


@pytest.mark.skipif(
    os.environ.get("RUN_LOCALSTACK_TESTS") != "1",
    reason="Set RUN_LOCALSTACK_TESTS=1 to run live LocalStack Secrets Manager tests",
)
def test_live_localstack_secrets_manager_read_and_missing_secret_error() -> None:
    secret_name = os.environ.get("SECRET_NAME") or "fog-mode/dev/credentials"
    loaded = secrets_client.get_secrets(secret_name, force_refresh=True)
    assert isinstance(loaded, dict)
    assert loaded.get("EXTERNAL_WEATHER_ENDPOINT", "").startswith("http")
    assert "ENABLE_LIVE_WEATHER" in loaded

    with pytest.raises(secrets_client.SecretsManagerError):
        secrets_client.get_secrets("fog-mode/nonexistent/secret-check", force_refresh=True)

