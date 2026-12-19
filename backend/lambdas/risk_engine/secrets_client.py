from __future__ import annotations

from collections.abc import Mapping
import copy
import json
import logging
import os
import time
from typing import Any
from urllib.parse import urlparse

import boto3
from botocore.exceptions import BotoCoreError, ClientError

__all__ = [
    "DEFAULT_TTL_SECONDS",
    "SecretsManagerError",
    "clear_cache",
    "create_secrets_client",
    "get_secrets",
    "resolve_secrets_endpoint",
]

logger = logging.getLogger(__name__)

DEFAULT_TTL_SECONDS = 600
_DEFAULT_LOCALSTACK_ENDPOINT = "http://localhost:4566"
_DEFAULT_REGION = "ap-south-1"
_TRUTHY_VALUES = ("1", "true", "yes", "on")


class SecretsManagerError(RuntimeError):
    """Raised when required application secrets cannot be loaded or validated."""


_CACHE: dict[tuple[str, str | None, str], tuple[dict[str, Any], float]] = {}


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
            logger.error("Invalid ttl_seconds=%r for Secrets Manager cache", ttl_seconds)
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


def create_secrets_client(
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
    return boto3.client("secretsmanager", **client_kwargs)


def clear_cache() -> None:
    _CACHE.clear()


def _extract_secret_text(response: Any, secret_name: str) -> str:
    if not isinstance(response, dict):
        logger.error("Secrets Manager returned non-dict response for secret '%s'", secret_name)
        raise SecretsManagerError(
            f"Secrets Manager returned an invalid response for '{secret_name}'"
        )

    secret_string = response.get("SecretString")
    if isinstance(secret_string, str):
        if not secret_string.strip():
            logger.error("Secret '%s' has an empty SecretString", secret_name)
            raise SecretsManagerError(f"Secret '{secret_name}' has an empty SecretString")
        return secret_string

    secret_binary = response.get("SecretBinary")
    if isinstance(secret_binary, (bytes, bytearray)):
        try:
            decoded = bytes(secret_binary).decode("utf-8")
        except UnicodeDecodeError as exc:
            logger.error("Secret '%s' SecretBinary is not valid UTF-8", secret_name)
            raise SecretsManagerError(
                f"Secret '{secret_name}' SecretBinary is not valid UTF-8"
            ) from exc
        if not decoded.strip():
            logger.error("Secret '%s' has an empty SecretBinary", secret_name)
            raise SecretsManagerError(f"Secret '{secret_name}' has an empty SecretBinary")
        return decoded

    logger.error("Secret '%s' is missing SecretString", secret_name)
    raise SecretsManagerError(f"Secret '{secret_name}' is missing SecretString")


def get_secrets(
    secret_name: str | None = None,
    *,
    force_refresh: bool = False,
    ttl_seconds: int | None = None,
    env: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    source = os.environ if env is None else env
    resolved_secret_name = _clean_str(secret_name)
    if resolved_secret_name is None:
        resolved_secret_name = _clean_str(source.get("SECRET_NAME"))
    if resolved_secret_name is None:
        logger.error("SECRET_NAME is not configured; cannot load Secrets Manager credentials")
        raise SecretsManagerError("SECRET_NAME is not configured")

    ttl = _resolve_ttl_seconds(ttl_seconds, source)
    endpoint_url = resolve_secrets_endpoint(source)
    region_name = _clean_str(source.get("AWS_REGION")) or _DEFAULT_REGION
    cache_key = (resolved_secret_name, endpoint_url, region_name)

    now = time.monotonic()
    if not force_refresh and cache_key in _CACHE:
        cached_payload, expires_at = _CACHE[cache_key]
        if now < expires_at:
            return copy.deepcopy(cached_payload)

    try:
        client = create_secrets_client(endpoint_url, region_name, env=source)
        response = client.get_secret_value(SecretId=resolved_secret_name)
    except ClientError as exc:
        err = exc.response.get("Error", {}) if hasattr(exc, "response") else {}
        code = err.get("Code", "ClientError")
        logger.error(
            "Failed to fetch secret '%s' from Secrets Manager (%s)",
            resolved_secret_name,
            code,
        )
        raise SecretsManagerError(
            f"Failed to fetch secret '{resolved_secret_name}' from Secrets Manager ({code})"
        ) from exc
    except (BotoCoreError, OSError) as exc:
        logger.error(
            "Secrets Manager request failed for secret '%s': %s",
            resolved_secret_name,
            type(exc).__name__,
        )
        raise SecretsManagerError(
            f"Secrets Manager request failed for secret '{resolved_secret_name}': {type(exc).__name__}"
        ) from exc

    raw_text = _extract_secret_text(response, resolved_secret_name)

    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        logger.error("Secret '%s' does not contain valid JSON", resolved_secret_name)
        raise SecretsManagerError(
            f"Secret '{resolved_secret_name}' does not contain valid JSON"
        ) from exc

    if not isinstance(parsed, dict) or not parsed:
        logger.error("Secret '%s' must be a non-empty JSON object", resolved_secret_name)
        raise SecretsManagerError(
            f"Secret '{resolved_secret_name}' must be a non-empty JSON object"
        )

    weather_endpoint = parsed.get("EXTERNAL_WEATHER_ENDPOINT")
    if weather_endpoint is not None and (
        not isinstance(weather_endpoint, str)
        or (weather_endpoint.strip() != "" and not _is_valid_http_url(weather_endpoint))
    ):
        logger.error(
            "Secret '%s' has invalid EXTERNAL_WEATHER_ENDPOINT",
            resolved_secret_name,
        )
        raise SecretsManagerError(
            f"Secret '{resolved_secret_name}' has invalid EXTERNAL_WEATHER_ENDPOINT"
        )

    _CACHE[cache_key] = (copy.deepcopy(parsed), time.monotonic() + ttl)
    return copy.deepcopy(parsed)

