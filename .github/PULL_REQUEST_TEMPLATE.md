## Summary

Describe what this PR changes and why.

## Type of Change

- [ ] Bug fix
- [ ] New feature
- [ ] UI / 3D corridor polish
- [ ] Infrastructure / CI / Docs

## Screenshots / Video (Required for UI or 3D Changes)

- Desktop (`1440x900`):
- Mobile (`393x852`):

## Verification Checklist

- [ ] `npx tsc --noEmit && npm run build` passes in `frontend/`
- [ ] `python -m pytest backend/tests -q` passes
- [ ] Zero `.env` files, API keys, or hardcoded internal URLs committed
- [ ] `backend/lambdas/risk_engine/engine.py` remains pure and deterministic

## Risk & Rollback Note

Describe any deployment risks, new env variables, and how to roll back cleanly.

