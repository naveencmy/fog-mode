# Multi-stage build for Kernelraise / Fogline Risk Engine API
FROM python:3.12-slim AS builder

WORKDIR /build
COPY lambdas/risk_engine/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=3000 \
    AWS_REGION=ap-south-1 \
    APP_VERSION=1.0.0

RUN groupadd --system appgroup && useradd --system --gid appgroup appuser

WORKDIR /app
COPY --from=builder /install /usr/local
COPY lambdas ./lambdas
COPY scripts ./scripts

RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/healthz', timeout=3)" || exit 1

CMD ["python", "scripts/local_api_server.py", "--host", "0.0.0.0", "--port", "3000"]

