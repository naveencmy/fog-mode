from __future__ import annotations

import json
from typing import Any, Callable, Awaitable
from urllib.parse import parse_qs

from mangum import Mangum

try:
    from .handler import lambda_handler
except ImportError:
    from handler import lambda_handler


async def app(
    scope: dict[str, Any],
    receive: Callable[[], Awaitable[dict[str, Any]]],
    send: Callable[[dict[str, Any]], Awaitable[None]],
) -> None:
    """Minimal ASGI adapter delegating HTTP requests to ``lambda_handler``."""
    if scope.get("type") != "http":
        return

    body_chunks: list[bytes] = []
    more_body = True
    while more_body:
        message = await receive()
        if message.get("type") == "http.request":
            chunk = message.get("body", b"")
            if chunk:
                body_chunks.append(chunk)
            more_body = bool(message.get("more_body", False))
        else:
            more_body = False

    raw_body = b"".join(body_chunks).decode("utf-8") if body_chunks else ""
    raw_query = (scope.get("query_string") or b"").decode("utf-8")
    parsed_qs = {
        k: v[-1]
        for k, v in parse_qs(raw_query, keep_blank_values=True).items()
        if v
    }
    headers = {
        k.decode("latin-1"): v.decode("latin-1")
        for k, v in (scope.get("headers") or [])
    }

    event: dict[str, Any] = {
        "version": "2.0",
        "rawPath": scope.get("path", "/"),
        "rawQueryString": raw_query,
        "headers": headers,
        "queryStringParameters": parsed_qs or None,
        "requestContext": {
            "http": {
                "method": scope.get("method", "GET"),
                "path": scope.get("path", "/"),
            }
        },
        "body": raw_body,
        "isBase64Encoded": False,
    }

    response = lambda_handler(event, None)
    status_code = int(response.get("statusCode", 200))
    resp_headers = [
        (str(k).lower().encode("latin-1"), str(v).encode("latin-1"))
        for k, v in (response.get("headers") or {}).items()
    ]
    resp_body = response.get("body", "")
    if not isinstance(resp_body, str):
        resp_body = json.dumps(resp_body, default=str)

    await send(
        {
            "type": "http.response.start",
            "status": status_code,
            "headers": resp_headers,
        }
    )
    await send(
        {
            "type": "http.response.body",
            "body": resp_body.encode("utf-8"),
        }
    )


handler = Mangum(app, lifespan="off")

