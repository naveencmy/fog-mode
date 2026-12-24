from __future__ import annotations

from collections.abc import Mapping
import copy
import logging
import os
import time
from typing import Any
from urllib.parse import urlparse

import boto3
from botocore.exceptions import BotoCoreError, ClientError

__all__ = [
    "DEFAULT_SSM_PATH",
    "DEFAULT_TTL_SECONDS",
    "SecretsManagerError",
    "clear_cache",
    "create_secrets_client",
    "create_ssm_client",
    "get_secrets",
    "get_ssm_parameters",
    "resolve_secrets_endpoint",
]

logger = logging.getLogger(__name__)

DEFAULT_TTL_SECONDS = 600
DEFAULT_SSM_PATH = "/fog-mode/prod/"
_DEFAULT_LOCALSTACK_ENDPOINT = "http://localhost:4566"
_DEFAULT_REGION = "ap-south-1"
_TRUTHY_VALUES = ("1", "true", "yes", "on")


class SecretsManagerError(RuntimeError):
    """Raised when required application configuration cannot be loaded or validated."""


# Module-level cache so warm Lambda invocations make zero extra SSM calls.
_SSM_CONFIG_CACHE: dict[tuple[str, str | None, str], tuple[dict[str, Any], float]] = {}
_CACHE = _SSM_CONFIG_CACHE


def _clean_str(value: Any) -> str | None:
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def _is_truthy(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in _TRUTHY_VALUES
    return False


def _is_valid_http_url(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    stripped = value.strip()
    if not stripped:
        return False
    parsed = urlparse(stripped)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def _resolve_ttl_seconds(
    ttl_seconds: int | None, env: Mapping[str, str]
) -> float:
    if ttl_seconds is not None:
        if isinstance(ttl_seconds, bool) or not isinstance(ttl_seconds, (int, float)) or ttl_seconds <= 0:
            logger.error("Invalid ttl_seconds=%r for SSM parameter cache", ttl_seconds)
            raise SecretsManagerError("SECRETS_CACHE_TTL_SECONDS must be a positive number")
        return float(ttl_seconds)

    raw_ttl = _clean_str(env.get("SECRETS_CACHE_TTL_SECONDS"))
    if raw_ttl is None:
        return float(DEFAULT_TTL_SECONDS)

    try:
        parsed_ttl = float(raw_ttl)
    except ValueError as exc:
        logger.error("Invalid SECRETS_CACHE_TTL_SECONDS value")
        raise SecretsManagerError("SECRETS_CACHE_TTL_SECONDS must be a positive number") from exc

    if parsed_ttl <= 0:
        logger.error("Non-positive SECRETS_CACHE_TTL_SECONDS value")
        raise SecretsManagerError("SECRETS_CACHE_TTL_SECONDS must be a positive number")
    return parsed_ttl


def resolve_secrets_endpoint(env: Mapping[str, str] | None = None) -> str | None:
    source = os.environ if env is None else env

    localstack_endpoint = _clean_str(source.get("LOCALSTACK_ENDPOINT"))
    if localstack_endpoint is not None:
        return localstack_endpoint

    if _is_truthy(source.get("USE_LOCALSTACK")):
        aws_endpoint = _clean_str(source.get("AWS_ENDPOINT_URL"))
        return aws_endpoint if aws_endpoint is not None else _DEFAULT_LOCALSTACK_ENDPOINT

    aws_endpoint = _clean_str(source.get("AWS_ENDPOINT_URL"))
    if aws_endpoint is not None:
        return aws_endpoint

    return None


def create_ssm_client(
    endpoint_url: str | None = None,
    region_name: str = _DEFAULT_REGION,
    env: Mapping[str, str] | None = None,
) -> Any:
    source = os.environ if env is None else env
    resolved_region = _clean_str(region_name) or _DEFAULT_REGION
    client_kwargs: dict[str, Any] = {"region_name": resolved_region}
    cleaned_endpoint = _clean_str(endpoint_url)
    if cleaned_endpoint is not None:
        client_kwargs["endpoint_url"] = cleaned_endpoint
        client_kwargs["aws_access_key_id"] = (
            _clean_str(source.get("AWS_ACCESS_KEY_ID")) or "test"
        )
        client_kwargs["aws_secret_access_key"] = (
            _clean_str(source.get("AWS_SECRET_ACCESS_KEY")) or "test"
        )
    return boto3.client("ssm", **client_kwargs)


def create_secrets_client(
    endpoint_url: str | None = None,
    region_name: str = _DEFAULT_REGION,
    env: Mapping[str, str] | None = None,
) -> Any:
    """Backward-compatible alias returning the cached SSM Parameter Store client."""
    return create_ssm_client(endpoint_url=endpoint_url, region_name=region_name, env=env)


def clear_cache() -> None:
    _SSM_CONFIG_CACHE.clear()


def _resolve_ssm_path(path_arg: str | None, env: Mapping[str, str]) -> str:
    env_path = _clean_str(env.get("SSM_PARAMETER_PATH"))
    if path_arg is not None and path_arg.strip().startswith("/"):
        raw = path_arg.strip()
    elif env_path is not None:
        raw = env_path
    else:
        raw = DEFAULT_SSM_PATH
    if not raw.startswith("/"):
        raw = f"/{raw}"
    if not raw.endswith("/"):
        raw = f"{raw}/"
    return raw


def get_ssm_parameters(
    path: str | None = None,
    *,
    force_refresh: bool = False,
    ttl_seconds: int | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    source = os.environ if env is None else env
    ssm_path = _resolve_ssm_path(path, source)
    ttl = _resolve_ttl_seconds(ttl_seconds, source)
    endpoint_url = resolve_secrets_endpoint(source)
    region_name = _clean_str(source.get("AWS_REGION")) or _DEFAULT_REGION
    cache_key = (ssm_path, endpoint_url, region_name)

    now = time.monotonic()
    if not force_refresh and cache_key in _SSM_CONFIG_CACHE:
        cached_payload, expires_at = _SSM_CONFIG_CACHE[cache_key]
        if now < expires_at:
            return copy.deepcopy(cached_payload)

    parsed: dict[str, Any] = {}
    try:
        client = create_ssm_client(endpoint_url, region_name, env=source)
        next_token: str | None = None
        while True:
            kwargs: dict[str, Any] = {
                "Path": ssm_path,
                "Recursive": True,
                "WithDecryption": True,
            }
            if next_token:
                kwargs["NextToken"] = next_token
            response = client.get_parameters_by_path(**kwargs)
            if not isinstance(response, dict):
                raise SecretsManagerError(
                    f"SSM Parameter Store returned an invalid response for '{ssm_path}'"
                )
            for param in response.get("Parameters", []):
                if not isinstance(param, dict):
                    continue
                name = _clean_str(param.get("Name"))
                value = param.get("Value")
                if name is None or value is None:
                    continue
                key = name.rstrip("/").split("/")[-1]
                if key:
                    parsed[key] = str(value)
            next_token = response.get("NextToken")
            if not next_token:
                break
    except ClientError as exc:
        err = exc.response.get("Error", {}) if hasattr(exc, "response") else {}
        code = err.get("Code", "ClientError")
        logger.error(
            "Failed to fetch SSM parameters under '%s' (%s)",
            ssm_path,
            code,
        )
        raise SecretsManagerError(
            f"Failed to fetch SSM parameters under '{ssm_path}' ({code})"
        ) from exc
    except (BotoCoreError, OSError) as exc:
        logger.error(
            "SSM Parameter Store request failed for '%s': %s",
            ssm_path,
            type(exc).__name__,
        )
        raise SecretsManagerError(
            f"SSM Parameter Store request failed for '{ssm_path}': {type(exc).__name__}"
        ) from exc

    if not parsed:
        logger.error("No SSM parameters found under '%s'", ssm_path)
        raise SecretsManagerError(f"No SSM parameters found under '{ssm_path}'")

    # Safely normalize boolean strings so callers handle "true"/"false" cleanly.
    for bool_key in ("USE_LIVE_RAIL_API", "ENABLE_LIVE_WEATHER"):
        if bool_key in parsed:
            parsed[bool_key] = "true" if str(parsed[bool_key]).strip().lower() == "true" else "false"

    weather_endpoint = parsed.get("EXTERNAL_WEATHER_ENDPOINT")
    if weather_endpoint is not None and (
        not isinstance(weather_endpoint, str)
        or (weather_endpoint.strip() != "" and not _is_valid_http_url(weather_endpoint))
    ):
        logger.error(
            "SSM path '%s' has invalid EXTERNAL_WEATHER_ENDPOINT",
            ssm_path,
        )
        raise SecretsManagerError(
            f"SSM path '{ssm_path}' has invalid EXTERNAL_WEATHER_ENDPOINT"
        )

    _SSM_CONFIG_CACHE[cache_key] = (copy.deepcopy(parsed), time.monotonic() + ttl)
    return copy.deepcopy(parsed)


def get_secrets(
    secret_name: str | None = None,
    *,
    force_refresh: bool = False,
    ttl_seconds: int | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Load cached runtime configuration from AWS SSM Parameter Store."""
    return get_ssm_parameters(
        path=secret_name,
        force_refresh=force_refresh,
        ttl_seconds=ttl_seconds,
        env=env,
    )
