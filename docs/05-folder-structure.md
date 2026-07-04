# Folder Structure (Step 5)

Layout is on disk now (each leaf folder has a one-line `README.md` explaining its purpose and which step fills it in — that's more useful to browse than an empty directory, since this repo isn't under git yet).

```
ld-feedback-manager/
├── docs/                         Steps 1-6, 9, 11-12 design docs (this series)
├── wireframes/index.html         Step 4 — static, open directly in a browser
│
├── backend/                      Node.js + TypeScript + Express (Step 7)
│   ├── prisma/
│   │   └── schema.prisma         Step 2 — source of truth for the DB
│   ├── src/
│   │   ├── routes/               HTTP layer only — no business logic
│   │   ├── services/
│   │   │   ├── reminder-engine/  the tick logic (§5 of the architecture doc)
│   │   │   ├── classification/   AI reply classification (§6)
│   │   │   ├── analytics/        AI analytics summaries
│   │   │   └── assistant/        AI Assistant tool-calling
│   │   ├── integrations/
│   │   │   ├── google-sheets/
│   │   │   ├── gmail/
│   │   │   ├── drive/
│   │   │   ├── google-auth/
│   │   │   └── claude/
│   │   ├── db/                   Prisma client wiring
│   │   ├── middleware/           auth guard, OIDC guard on /internal/tick, error handling
│   │   ├── config/                typed env loading
│   │   └── jobs/                  /internal/tick entrypoint
│   └── tests/
│
├── frontend/                     React + TypeScript + Vite (Step 8)
│   ├── src/
│   │   ├── pages/                 one component per wireframe screen
│   │   ├── components/            shared UI (status pill, table, confirm dialog...)
│   │   ├── api/                   typed client for backend /api/*
│   │   ├── hooks/                 React Query data hooks
│   │   └── state/                 minimal client-only state
│   └── public/
│
└── infra/                         Cloud Run / Scheduler / CI config (Step 12)
```

## Why this shape

**Two independent packages (`backend/`, `frontend/`), not a shared-tooling monorepo.** At this size (one internal app, one team) a workspace tool (Turborepo/Nx) would add config overhead without a payoff — there's no third package that needs to share code with both. If a shared types package becomes worth it once the API contracts (Step 6) stabilize, it's a `packages/shared-types` addition later, not a restructure.

**`routes/` vs `services/` split in the backend.** Keeps Express-specific code (req/res, status codes) out of the business logic, so the reminder engine, classification, and analytics logic can be unit-tested without spinning up HTTP — and so the AI Assistant (`services/assistant/`) can call the exact same service functions the routes call, which is the mechanism behind "chat actions == button actions" from Step 3 §8.

**`integrations/` isolates every external API.** Each of Sheets/Gmail/Drive/Google-Auth/Claude gets its own folder so a credential change, quota issue, or SDK version bump touches one place, not code scattered through services.

**`jobs/` is separate from `routes/`.** `/internal/tick` is technically an HTTP endpoint (Cloud Scheduler calls it over HTTPS) but conceptually a scheduled job, not a user-facing API route — keeping it out of `routes/` avoids it showing up next to the public API surface documented in Step 6.

**No `worker/` package yet.** Step 1 §9 flagged Cloud Tasks as the future scaling seam. Until that's needed, `jobs/` runs in-process inside the same Cloud Run service as the API — no separate deployable to maintain prematurely.

## Naming/config conventions carried into later steps

- Backend: `camelCase.ts` files, one exported class/function per file where reasonable, path aliases avoided in favor of relative imports (simpler in a project this size).
- Frontend: `PascalCase.tsx` for components, colocated `*.test.tsx` when Step 11 adds tests.
- Both packages get their own `package.json`, `tsconfig.json`, `.env.example` — written when we actually implement each (Steps 7 and 8), not stubbed now, so they aren't immediately stale.

---
**Next step (pending your approval):** Step 6 — API design (REST endpoint list + request/response contracts for trainings, participants, reminders, reports, auth, and the AI Assistant).
