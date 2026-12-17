# Fog Mode (Kernelraise)

Intelligent railway connection risk monitoring & winter fog radar.

## Repository Structure

```text
fog-mode/
├── backend/
│   ├── docker-compose.yml          # LocalStack (DynamoDB, SNS, Lambda, Events)
│   ├── template.yaml               # AWS SAM template (ap-south-1)
│   ├── samconfig.toml              # SAM deployment config
│   ├── lambdas/
│   │   └── risk_engine/
│   │       ├── engine.py           # Pure connection risk & fog-decay engine
│   │       ├── handler.py          # API Gateway & EventBridge Lambda handler
│   │       └── requirements.txt
│   ├── scripts/
│   │   ├── bootstrap_local.py      # Idempotent LocalStack table/topic/seed setup
│   │   └── fog_simulator.py        # 3-stage progressive LocalStack simulation
│   └── tests/                      # Backend & SAM IaC pytest suite
└── frontend/
    ├── src/                        # React + TypeScript + Tailwind UI
    ├── docs/                       # UI component selection docs
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── components.json
    ├── amplify.yml
    └── .env.example
```

## Quick Start

### Backend (LocalStack + Python)

```powershell
cd backend
docker compose up -d
..\.venv\Scripts\python.exe scripts\bootstrap_local.py
..\.venv\Scripts\python.exe scripts\fog_simulator.py
..\.venv\Scripts\python.exe -m pytest tests -v
```

### Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```
