# Contributing to FogLine

Thank you for helping improve railway transfer reliability during winter fog!

## Branching & Commit Conventions

- Branch from `main` using descriptive names:
  - `feat/<short-topic>`
  - `fix/<short-topic>`
  - `docs/<short-topic>`
- Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`).

## Local Development Setup

### Backend
```powershell
cd backend
docker compose up -d
..\.venv\Scripts\python.exe scripts\bootstrap_local.py
..\.venv\Scripts\python.exe scripts\local_api_server.py
```

### Frontend
```powershell
cd frontend
copy .env.example .env
npm ci
npm run dev
```

## Pull Request Checklist

- [ ] No `.env` files, API keys, or secrets included in the diff.
- [ ] `backend/lambdas/risk_engine/engine.py` remains pure and deterministic.
- [ ] Frontend typecheck and build pass: `npx tsc --noEmit && npm run build`.
- [ ] Backend test suite passes: `python -m pytest backend/tests -q`.
- [ ] UI/3D changes verified on desktop and mobile (`393x852`) with zero horizontal overflow.

