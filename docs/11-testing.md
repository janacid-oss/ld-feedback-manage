# Testing (Step 11)

## Same constraint as every prior step

Tests are written but **not run** — this environment has no Node runtime. Once you're on a machine with Node (or in Cloud Shell, per the Step 12 plan), run:

```bash
cd backend
npm install
npm test
```

## What's unit tested now, and why these specific pieces

Given no way to run anything locally, I prioritized testing the logic that's (a) easiest to get subtly wrong, and (b) pure enough to test without mocking Prisma, Gmail, Sheets, or Claude:

- [`tests/reminder-engine/templateRenderer.test.ts`](../backend/tests/reminder-engine/templateRenderer.test.ts) — merge-field substitution (`{{name}}` etc.) and the hours/days math for scheduling the next reminder. A bug here silently sends wrong emails or reminds people at the wrong time — worth locking down.
- [`tests/classification/confidenceGate.test.ts`](../backend/tests/classification/confidenceGate.test.ts) — the one-line rule that decides whether an AI classification auto-applies or lands in "needs review." I extracted this into its own [`confidenceGate.ts`](../backend/src/services/classification/confidenceGate.ts) *during this step*, specifically so it could be tested in isolation — it's the single most important safety rule in the app (nothing state-changing happens on a low-confidence guess), so it gets its own direct test rather than relying on it being exercised correctly as a side effect of some larger integration test.
- [`tests/importService.test.ts`](../backend/tests/importService.test.ts) — CSV column-detection (case-insensitive, order-independent), malformed-email flagging without dropping rows, and the import-token JWT round-trip. This is the wizard's first opportunity to silently lose or corrupt someone's participant list, so it's covered more thoroughly than most other pieces.

`tests/setupEnv.ts` stubs dummy values for every required env var before test files load — `config/env.ts` fails fast on missing config (correct for the real app), which otherwise makes even importing a pure module transitively fail in a test context with no `.env` file.

## What's deliberately NOT unit tested here, and what to do instead

Anything that talks to a real external system can't be meaningfully unit-tested without either mocking three different SDKs (Prisma, googleapis, Anthropic) in ways that risk testing the mocks instead of the code, or standing up real test infrastructure — both are disproportionate for this stage. Instead:

| Area | Why not unit tested | What to do instead |
|---|---|---|
| Reminder engine's Sheets diff + send loop | Needs a real Postgres + a real (or faithfully faked) Sheets response | Manual QA checklist below, against a real test training, once deployed |
| Gmail send/reply detection | Needs real Gmail API round-trip | Same — send yourself a test reminder, reply, confirm it's picked up next tick |
| Claude reply classification accuracy | Needs real API calls against realistic text, and "accuracy" isn't a unit-test assertion | Run a batch of 15-20 realistic sample replies (mix of clearly delayed/excluded/opted-out/completed/ambiguous) through the live `/trainings/{id}/replies` flow post-deploy and eyeball the confidence threshold — this is a calibration exercise, not a pass/fail test |
| AI Assistant tool-calling | Needs real Claude + real DB state to resolve names against | Manual QA: try each of the six example commands from the original spec against a test training with a few participants |
| Full OpenAPI contract | No way to spin up the server here | Once deployed, a quick pass with `curl`/Postman against each endpoint, or wire up `openapi.yaml` to a contract-testing tool like Dredd/Schemathesis if this needs to stay solid over time |

## Manual QA checklist (run once deployed — Step 12)

1. Sign in with a company Google account; confirm a personal Gmail account is rejected (`hd` domain check).
2. Create a training as Draft, come back later, upload participants, then Start it from the Dashboard — exercises the two-path activation from Step 7's refinement.
3. Manually submit the linked Google Form as a test participant; confirm the next tick marks them Completed and stops their reminders.
4. Reply to a reminder with a few different phrasings ("I'll do it Friday", "wasn't in this training", "please stop", "already submitted") and confirm each lands in the right bucket — or "Needs Review" if genuinely ambiguous.
5. Pause a training; confirm no reminders send and no sheet polling happens until Resumed.
6. Generate each report type; confirm the CSV downloads and, with "save to Drive" checked, the Drive link opens the same file.
7. Ask the AI Assistant each of the six example commands from the spec; confirm write actions show a confirm card and nothing changes until confirmed.
8. Delete a training; confirm it disappears from the Dashboard but its reminder history/audit log isn't gone (soft delete, per Step 2).

---
**Next step (pending your approval):** Step 12 — Deployment (Dockerfiles + Cloud Run/Cloud SQL/Cloud Scheduler, as copy-paste Cloud Shell commands).
