# API Design (Step 6)

Full contract: [`backend/openapi.yaml`](../backend/openapi.yaml) (OpenAPI 3.0). This doc explains the conventions behind it; Step 7 implements it route-for-route.

## Conventions

- **Base path `/api/v1`.** A version prefix costs nothing to add now and avoids a painful retrofit if the contract needs a breaking change later (e.g. once a mobile client or automation script depends on it).
- **Auth**: every route except `/auth/google` and `/internal/tick` requires the session cookie from Step 1 §4.4. No routes accept a raw Google ID token as a bearer credential — the backend's own session is the only thing that gets checked on every request.
- **Errors**: one envelope shape everywhere — `{ error: { code, message, details? } }` — so the frontend has one error-handling code path, not one per endpoint.
- **Pagination**: `page`/`pageSize` query params, `{ items, total }` response shape, on every list endpoint (trainings, participants, reminders). Simple offset pagination is enough at this scale (Step 1's assumed volume); cursor pagination would be over-engineering here.
- **Lifecycle actions are dedicated POST endpoints** (`/pause`, `/resume`, `/stop`), not a generic `PATCH { status }`. This matches the state machine in Step 3 §3 — each action has its own validity rules (e.g. `/resume` only valid from `PAUSED`), which is clearer as separate endpoints than as branching logic inside one generic status-setter.

## The import preview/commit split

`POST /participants/import/preview` → commit is two calls instead of one, deliberately: the wireframe (Step 4) shows a preview table with invalid rows flagged *before* anything is saved. Preview is **training-agnostic and stateless** — it runs during the Create Training wizard before a training even exists yet, parses/validates the file, and returns an `importToken`: a short-lived *signed JWT carrying the validated rows themselves*, not a server-side staging record. That statelessness matters on Cloud Run, where the request that previews and the request that commits could land on different autoscaled instances — there's no shared memory to stage anything in.

Commit happens one of two ways depending on where the admin is in the flow:
- **In one shot at creation**: `POST /trainings` accepts an optional `importToken`; if present, those participants are created together with the training itself.
- **Against an existing draft, later**: `POST /trainings/{id}/participants/import` commits a token against a training that was already saved.

Both paths call the same commit logic, so "Start Training" validation (Step 3 §2 — at least one valid participant, a stop condition set) is one function regardless of which path got there.

## The AI Assistant's confirm-token pattern

`POST /assistant/messages` never mutates state directly for write-intent commands — it returns a `pendingAction` with a short-lived `actionToken`. A separate `POST /assistant/confirm` executes it. Reasons:
1. Matches the UX from Step 3 §8 and Step 4's wireframe (a confirm card, not instant execution) for anything the AI infers from natural language rather than an explicit button click.
2. Keeps "what does this token let you do" server-verified and short-lived, rather than trusting the frontend to re-send the exact parsed parameters (which could be tampered with or stale) as an execute call.
3. `/assistant/confirm` calls the *same service functions* `routes/` calls elsewhere in the API (see docs/05-folder-structure.md) — the assistant is never a second, parallel implementation of "pause a training."

## Read vs. write in chat, made concrete

- `"Show pending participants"` → `assistant/messages` resolves this to (internally) the same query `GET /trainings/{id}/participants?status=PENDING` uses, and returns the answer inline — no `pendingAction`, nothing to confirm.
- `"Pause reminders for John"` → resolves to the same action as `POST /trainings/{id}/pause` (or a participant-level equivalent) but comes back as a `pendingAction` requiring `/assistant/confirm`.

## `/internal/tick`

Not part of the public API surface — authenticated with Google-issued OIDC (Cloud Scheduler's own identity), verified server-side, documented separately in the OpenAPI file's `security` scheme rather than alongside user-facing routes, so it's obvious at a glance this isn't something the frontend ever calls.

## One endpoint beyond the original spec

`POST .../participants/{id}/send-reminder-now` — not explicitly requested, but a near-zero-cost admin convenience once the reminder-sending code path exists (Step 7 will implement the underlying send function regardless, for the scheduled path). Flagging it here rather than silently including it — tell me to cut it if you'd rather keep the API surface to exactly what was specified.

## What's deliberately not in v1

- No bulk participant operations (e.g. "exclude these 5") beyond what the AI Assistant can express one at a time — add if it turns out to be a common manual workflow.
- No webhook/push endpoints — Gmail and Sheets are both polled on the scheduler tick (Step 1 §5-6), not pushed to us, so there's nothing to receive.

---
**Next step (pending your approval):** Step 7 — Backend implementation (routes, services, Prisma wiring, the tick job) against this contract.
