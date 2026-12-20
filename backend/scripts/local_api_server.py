from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import time
from typing import Any
from urllib.parse import parse_qs, urlsplit

_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from lambdas.risk_engine import handler  # noqa: E402
from scripts import bootstrap_local  # noqa: E402

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 3000


def _ensure_env_default(key: str, default: str) -> str:
    raw = os.environ.get(key)
    if raw is not None and raw.strip():
        return raw.strip()
    os.environ[key] = default
    return default


def configure_local_env() -> dict[str, str]:
    endpoint_url = _ensure_env_default(
        "AWS_ENDPOINT_URL", bootstrap_local.DEFAULT_ENDPOINT_URL
    )
    _ensure_env_default("USE_LOCALSTACK", "1")
    _ensure_env_default("LOCALSTACK_ENDPOINT", endpoint_url)
    region_name = _ensure_env_default("AWS_REGION", bootstrap_local.DEFAULT_REGION)
    _ensure_env_default("SECRET_NAME", bootstrap_local.DEFAULT_SECRET_NAME)
    _ensure_env_default("TRIPS_TABLE", bootstrap_local.TRIPS_TABLE_NAME)
    _ensure_env_default("STATIONS_TABLE", bootstrap_local.STATIONS_TABLE_NAME)

    existing_arn = os.environ.get("SNS_TOPIC_ARN", "").strip()
    if not existing_arn:
        _, sns = bootstrap_local.create_clients(endpoint_url, region_name)
        for attempt in range(3):
            try:
                existing_arn = bootstrap_local.ensure_topic(
                    sns, bootstrap_local.FOG_ALERTS_TOPIC_NAME
                )
                break
            except Exception as exc:
                if attempt < 2:
                    time.sleep(1.0)
                    continue
                print(
                    f"Warning: LocalStack SNS not ready ({exc}); using default topic ARN.",
                    file=sys.stderr,
                )
                existing_arn = (
                    f"arn:aws:sns:{region_name}:000000000000:"
                    f"{bootstrap_local.FOG_ALERTS_TOPIC_NAME}"
                )
        os.environ["SNS_TOPIC_ARN"] = existing_arn

    return {
        "endpoint_url": endpoint_url,
        "region_name": region_name,
        "secret_name": os.environ["SECRET_NAME"],
        "sns_topic_arn": existing_arn,
    }


def invoke_local_handler(
    method: str,
    raw_path: str,
    headers: dict[str, str] | None = None,
    body: str | None = None,
) -> dict[str, Any]:
    parsed = urlsplit(raw_path)
    path = parsed.path or "/"
    query_params = {
        key: values[-1]
        for key, values in parse_qs(parsed.query, keep_blank_values=True).items()
        if values
    }
    event: dict[str, Any] = {
        "httpMethod": method.upper(),
        "path": path,
        "rawPath": path,
        "queryStringParameters": query_params or None,
        "headers": headers or {},
        "body": body,
        "isBase64Encoded": False,
    }
    return handler.lambda_handler(event, None)


class _LocalApiRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _dispatch(self, method: str) -> None:
        content_length = int(self.headers.get("Content-Length") or 0)
        body_text: str | None = None
        if content_length > 0:
            body_text = self.rfile.read(content_length).decode("utf-8")

        req_headers = {k: v for k, v in self.headers.items()}
        try:
            resp = invoke_local_handler(
                method, self.path, headers=req_headers, body=body_text
            )
            status_code = int(resp.get("statusCode", 500))
            resp_headers = dict(resp.get("headers") or handler.CORS_HEADERS)
            resp_body = resp.get("body")
            body_bytes = (
                resp_body.encode("utf-8")
                if isinstance(resp_body, str)
                else b""
            )
        except Exception as exc:  # pragma: no cover - defensive wrapper guard
            status_code = 500
            resp_headers = dict(handler.CORS_HEADERS)
            body_bytes = json.dumps({"error": str(exc)}).encode("utf-8")

        self.send_response(status_code)
        for header_name, header_value in resp_headers.items():
            self.send_header(header_name, str(header_value))
        self.send_header("Content-Length", str(len(body_bytes)))
        self.end_headers()
        if body_bytes:
            self.wfile.write(body_bytes)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._dispatch("OPTIONS")

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch("POST")

    def do_PUT(self) -> None:  # noqa: N802
        self._dispatch("PUT")

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch("DELETE")

    def do_PATCH(self) -> None:  # noqa: N802
        self._dispatch("PATCH")


def create_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
) -> ThreadingHTTPServer:
    configure_local_env()
    return ThreadingHTTPServer((host, port), _LocalApiRequestHandler)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Local HTTP wrapper for Fog Mode Lambda handler backed by LocalStack"
    )
    parser.add_argument(
        "--host",
        default=os.environ.get("HOST", DEFAULT_HOST),
        help="Bind host (default: 127.0.0.1)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", str(DEFAULT_PORT))),
        help="Bind port (default: 3000)",
    )
    args = parser.parse_args(argv)

    cfg = configure_local_env()
    server = ThreadingHTTPServer((args.host, args.port), _LocalApiRequestHandler)
    print(
        f"Fog Mode local API server listening on http://{args.host}:{args.port} "
        f"(endpoint={cfg['endpoint_url']}, secret={cfg['secret_name']}, topic={cfg['sns_topic_arn']})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

