<div align="center">

<img src="frontend/public/brand/fogline-lockup.png" alt="FogLine" width="260" />

**Predictive Multi-Leg Rail Transfer Intelligence & Winter Fog Advisory**

<p>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/Frontend-React%2019%20%C2%B7%20TypeScript%20%C2%B7%20Vite-00658C?style=flat-square" alt="Frontend Build" /></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/Backend-AWS%20SAM%20%C2%B7%20Python%203.12-D97706?style=flat-square" alt="Backend" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0E7490?style=flat-square" alt="License: MIT" /></a>
  <a href="#advisory-only-disclaimer"><img src="https://img.shields.io/badge/Scope-Advisory%20Only-102F46?style=flat-square" alt="Advisory Only" /></a>
</p>

*Every winter rail connection, predicted before fog hits.*

</div>
````
##  🚀 Live  & Download

- **Web App:** [fog-line.amplify.app](https://fog-line.amplify.app/)
- **Android App (`.apk`):** [Download Latest Release](https://github.com/naveencmy/fog-mode/releases/latest)
---

## Live & Download

- **Web App:** [fog-line.amplify.app](https://fog-line.amplify.app/)
- **Android App (`.apk`):** [Download Latest Release](https://github.com/naveencmy/fog-mode/releases/latest)

## System Architecture

> Animated AWS Serverless & Live Telemetry Diagram ([interactive HTML version](docs/architecture.html))

![FogLine Animated AWS Serverless Architecture](https://file%2B.vscode-resource.vscode-cdn.net/e%3A/Projects/Products/Fog_mod/fog-mode/docs/architecture.svg)

---

## What FogLine Solves

Winter fog across North and Central India frequently compresses railway connection windows without warning. **FogLine** combines live environmental visibility, deterministic platform-walk physics, and probabilistic P50/P90 recovery modeling into a commuter-first workspace:

| Capability | Description |
| --- | --- |
| **3D Isometric Junction Story** | Lazy-loaded React Three Fiber / Three.js multi-level junction diorama showing inbound, connecting, fallback, and elevated metro consists with responsive mobile framing (`393×852`). |
| **Monitored Journeys Hub** | Persistent client (`localStorage`) + DynamoDB journey store grouped by `Active`, `Upcoming`, `Finished`, and `Missed / Alert` with one-tap live view and re-check. |
| **Live Corridor Radar** | Interactive Leaflet + OpenRailwayMap route visualization with real stop-by-stop coordinates and live Open-Meteo visibility telemetry. |
| **P50 / P90 Recovery Advisory** | Ranked catch-up and fallback options with confidence bands (`HIGH` / `DEGRADED` / `ABSTAIN`), station-transfer slack, and `SAFE_HOLD_REQUIRED` guidance. |
| **Resilient `DEGRADED` Mode** | Preserves last-known corridor snapshots and cached journeys during upstream feed outages without fabricating live ETAs. |
| **Transparent Policy Disclosure** | Dedicated `/about-and-terms` screen explaining P50/P90 uncertainty, 24-hour boarding-point cutoffs, and links to official IRCTC / Indian Railways rules. |

---

## Risk & Buffer Model

FogLine separates **physical feasibility** from **ticketing authority**:

1. **Platform & Mobility Scaling:** Base Foot Overbridge (FOB) transfer walks from `StationsTable` are scaled by passenger mobility (`1.0x` standard, `1.3x` heavy luggage, `1.8x` elderly / wheelchair).
2. **Fog Velocity Decay:** When visibility drops below `1000 m` (or fog weather codes `45`/`48` trigger) and corridor speeds fall below `35 km/h`, additional fog-delay penalties are applied deterministically inside `backend/lambdas/risk_engine/engine.py`.
3. **Probabilistic Slack (`recovery.py`):** Evaluates candidate onward/fallback options across `P50` (median) and `P90` (conservative) arrival quantiles, flagging tight `< 4 min` transfers as `HIGH_RISK_TRANSFER`.

---

## Tech Stack

[![FogLine Tech Stack Icons](https://skillicons.dev/icons?i=react,ts,vite,tailwind,threejs,python,aws,dynamodb,docker,vercel,githubactions)](https://skillicons.dev)

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`03 Aqua Clarity`), Motion, Three.js / React Three Fiber, Leaflet + OpenRailwayMap
- **Backend:** Python 3.12 (Mangum ASGI + AWS Lambda), AWS SAM (`ap-south-1`), Amazon API Gateway, Amazon DynamoDB, Amazon EventBridge, Amazon SNS, AWS Secrets Manager
- **Live Data:** Open-Meteo Weather/Visibility API + configurable Indian Railways live status adapter
- **Quality & CI:** Vitest, Pytest, Docker multi-stage build, GitHub Actions, Dependabot

---

## Local Quick Start

### Option 1 — Full-Stack Docker Compose (Repo Root)

```powershell
copy .env.example .env
docker compose up --build
```

### Option 2 — LocalStack Backend + Vite Dev Frontend

**1\. Start Backend (`ap-south-1` LocalStack + API Server):**

```powershell
cd backend
docker compose up -d
..\.venv\Scripts\python.exe scripts\bootstrap_local.py
..\.venv\Scripts\python.exe scripts\local_api_server.py
```

**2\. Start Frontend:**

```powershell
cd frontend
copy .env.example .env
npm ci
npm run dev
```

---

## Environment Variables

| Variable | Scope | Description | Example |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Frontend | Backend API base URL | `https://api.example.com` |
| `CORS_ALLOWED_ORIGINS` | Backend | Comma-separated allowed frontend origins | `https://fogline.vercel.app` |
| `AWS_REGION` | Backend | AWS deployment region | `ap-south-1` |
| `TRIPS_TABLE` | Backend | DynamoDB Trips table name | `TripsTable` |
| `STATIONS_TABLE` | Backend | DynamoDB Stations table name | `StationsTable` |
| `SECRET_NAME` | Backend | Secrets Manager JSON secret name | `fog-mode/prod/credentials` |
| `SNS_TOPIC_ARN` | Backend | SNS topic ARN for critical fog alerts | `arn:aws:sns:ap-south-1:...` |
| `USE_LOCALSTACK` | Local Dev | Set `1` to target LocalStack | `1` |
| `APP_VERSION` | Backend | Build version returned by `/healthz` | `1.0.0` |

---

## Deployment

- **Frontend (Vercel):** Connect `frontend/` as the root directory ([vercel.json](frontend/vercel.json) configures SPA rewrites, CSP/security headers, and immutable `/assets/*` caching) and set `VITE_API_BASE_URL`.
- **Backend (AWS SAM):** `cd backend && sam build && sam deploy` (targets `ap-south-1` via [template.yaml](backend/template.yaml) & [samconfig.toml](backend/samconfig.toml)).
- **Backend (Container):** Build [backend/Dockerfile](backend/Dockerfile) (`HEALTHCHECK` on `/healthz`) and supply the backend environment variables above.

---

## Advisory-Only Disclaimer

All transfer predictions, buffer estimates, and recovery options generated by **FogLine** are **strictly advisory**. FogLine never auto-books tickets, never modifies PNRs, and never guarantees boarding authority. Always verify live station announcements and statutory rules before acting:

- [IRCTC Boarding Point Change Rules](https://contents.irctc.co.in/en/boardingPointChange.html)
- [IRCTC Boarding Point Change Guidelines (PDF)](https://contents.irctc.co.in/en/BoardingPointChangeEnglish.pdf)
- [Indian Railways Refund Rules](https://www.indianrail.gov.in/refund_Rules.html)
- [IRCTC Cancellation & TDR Rules (PDF)](https://contents.irctc.co.in/en/CancellationRulesforIRCTCTrain.pdf)

---

## Community & License

- [Contributing Guide](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [Changelog](CHANGELOG.md)
- Licensed under the [MIT License](LICENSE) © 2026 Team FogLine.