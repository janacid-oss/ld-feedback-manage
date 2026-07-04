# Backend Implementation (Step 7)

Full source under [`backend/src`](../backend/src), implementing every route in [`backend/openapi.yaml`](../backend/openapi.yaml) against the [Step 2 schema](../backend/prisma/schema.prisma). This doc covers how to run it, what changed from the design docs during implementation, and what's explicitly out of scope for v1.

## Important: not runnable on this machine

This dev environment has no Node.js runtime, so none of this has been executed, type-checked, or tested locally — I've written and manually traced it carefully, but **`npm install && npm run build` needs to happen on a machine (or CI) with Node 20+ before this is trusted**. Treat this as a thorough first draft to compile and smoke-test, not as verified-working code. Step 11 (Testing) will add automated tests to run in that environment.

## Running it (once you're on a machine with Node)

```bash
cd backend
npm install
cp .env.example .env   # fill in real values — see docs/09-google-setup.md (Step 9) for where they come from
npm run prisma:migrate:dev   # creates the Postgres schema
npm run dev                  # starts on :8080
```

`/internal/tick` requires a real Google-signed OIDC bearer token in practice (Cloud Scheduler provides this automatically once deployed — Step 12); there's no way to call it by hand except with `gcloud auth print-identity-token`.

## Refinements made during implementation (beyond Step 6's contract)

Writing the actual code surfaced a few gaps in the API design that are now fixed in both `openapi.yaml` and `docs/06-api-design.md`:

1. **Participant import is now training-agnostic at the preview stage.** `POST /participants/import/preview` no longer takes a `trainingId` — during the Create Training wizard, no training exists yet to scope it to. It returns a signed `importToken` (the parsed rows themselves, not a server-side staging record — necessary because Cloud Run instances are stateless and the preview/commit calls could land on different instances). Commit happens either inline via `importToken` on `POST /trainings`, or later via `POST /trainings/{id}/participants/import` for a draft that already exists.
2. **Added `POST /trainings/{id}/start`** for activating a training that was saved as a draft earlier — the original design only had this bundled into creation, but Step 3's own flow diagram shows Draft → Running as a later, separate action too.
3. **Reports always persist to Drive**, not just when `saveToDrive` is set — there's no local disk on Cloud Run to hand back a temporary download link from, so Drive (already a required integration) doubles as the storage backend. `saveToDrive` now just controls whether the Drive "view" link is surfaced to the admin; the direct-download link is always returned.
4. **PDF report format returns `501 Not Implemented`** rather than a half-working stub — v1 only generates CSV. Flagging this rather than quietly shipping a broken PDF button.

## Design decisions worth knowing about

**`Participant.nextReminderAt = null` means "on hold."** This single nullable field (already in the Step 2 schema) does triple duty: it's null before a training starts sending, it's set to `null` when a stop condition is hit, and it's what the AI Assistant's `pause_participant`/`resume_participant` tools toggle. There's no separate "paused" participant status — pausing an individual person doesn't fit any of the six `ParticipantStatus` values, so it's modeled as "no reminder currently scheduled" instead. This wasn't explicit in Step 3's flow, so flagging it now: if you want a participant-level status visible on the Participants table (distinct from just an empty "next reminder" column), that's a schema change, not just a code change.

**The AI Assistant's write actions are stateless, signed tokens — not a database or in-memory queue.** `POST /assistant/messages` returns a `pendingAction.actionToken` that's a short-lived (5 min) JWT encoding the exact tool call. `POST /assistant/confirm` verifies and executes it. This means confirmation works correctly even if Cloud Run scaled the confirming request to a different instance than the one that proposed it — nothing needs to be shared/remembered server-side between the two calls. The same technique is reused for the participant-import `importToken`.

**Reply threading is best-effort, not RFC-strict.** Gmail's `threadId` is passed on send so replies land in a visually grouped conversation, but our own reply-detection doesn't depend on that — it looks up each participant's *most recent Reminder row* to get the `gmailThreadId` we recorded ourselves, and polls that thread directly. Visual threading in the participant's inbox and our ability to find their reply are decoupled on purpose.

**The AI Assistant has no server-side conversation memory (yet).** Each `/assistant/messages` call is a fresh single-turn request to Claude — `conversationId` is round-tripped for the frontend's benefit (so it can keep a local transcript) but the backend doesn't store or replay prior turns. Multi-turn context (e.g. "no, the OTHER John") would need a `Conversation`/`Message` table, deliberately not added to the Step 2 schema to avoid scope creep before the core workflow works. Flag if this is needed sooner rather than later.

**Confidence-gated AI actions, everywhere.** Both reply classification (Step 3 §6) and AI Assistant write actions (Step 3 §8) share the same philosophy: nothing state-changing happens on a guess. Low-confidence/`UNCLEAR` replies land in `needsReview`; every assistant write action requires the explicit `/assistant/confirm` round-trip. There's no "auto-execute if confidence is very high" shortcut — deliberately, since a wrong auto-action (stopping someone's reminders) is worse than an extra click.

## Deliberately out of scope for v1 (flagged, not hidden)

- No pagination cursor / cache invalidation strategy beyond simple offset pagination (fine at this scale, per Step 6).
- No rate-limit handling for Gmail/Sheets API quotas — the tick loop processes trainings sequentially; Step 1 §9 already flags Cloud Tasks as the fan-out seam if this becomes a real bottleneck.
- No retry/backoff on failed sends — a failed reminder in one tick is simply retried next tick since `nextReminderAt` isn't advanced until a send actually succeeds.
- Bounce handling for `INVALID_EMAIL` beyond format validation at import — deferred to Step 9 (needs Gmail delivery-failure notification parsing).

---
**Next step (pending your approval):** Step 8 — Frontend implementation (React/Vite app consuming this API, matching the Step 4 wireframes).
