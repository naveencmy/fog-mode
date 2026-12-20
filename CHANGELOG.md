# Changelog

All notable changes to **FogLine** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-20

### Added
- **Deterministic Connection Risk Engine (`backend/lambdas/risk_engine/engine.py`):** Evaluates multi-leg rail transfers with platform walk matrices, mobility multipliers (`1.0x`, `1.3x`, `1.8x`), and winter fog velocity penalties.
- **AWS Serverless Handler & Live Telemetry (`handler.py`, `live_data.py`, `recovery.py`):** API Gateway HTTP/REST endpoints (`/trips`, `/stations`, `/resolve-journey`, `/evaluate-trip`, `/v1/suggestions/recovery`, `/v1/health/feeds`, `/healthz`, `/readyz`) with Open-Meteo visibility integration, AWS Secrets Manager support, and EventBridge scheduled sweeps.
- **3D Isometric Junction Story (`JunctionStationStory.tsx`):** Interactive React Three Fiber / Three.js multi-level station diorama with animated trains, elevated metro viaduct, and mobile-responsive camera framing.
- **Monitored Journeys Hub & Dual-Theme UI (`03 Aqua Clarity` / `05 Deep Aqua`):** Persistent journey tracking (`localStorage` + DynamoDB sync), P50/P90 Recovery & Catch-Up Advisory drawer, Leaflet + OpenRailwayMap corridor radar, and `/about-and-terms` disclosure page.
- **Production & Community Tooling:** `frontend/vercel.json`, `backend/Dockerfile`, root `docker-compose.yml`, `.github/workflows/ci.yml`, Dependabot config, and GitHub community templates.

