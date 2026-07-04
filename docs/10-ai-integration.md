# AI Integration (Step 10)

The three Claude call sites were actually built in Step 7 (they're core to the reminder/reply workflow, not bolt-on), so this step is a focused review pass: confirming model choice, checking each call site is doing the *minimum* necessary to stay cheap and reliable, and documenting failure behavior that wasn't spelled out yet.

## Model choice

`CLAUDE_MODEL` env var, defaulting to **`claude-sonnet-4-6`** (see [`backend/.env.example`](../backend/.env.example)) — set once in [`integrations/claude/claudeClient.ts`](../backend/src/integrations/claude/claudeClient.ts) and reused by all three call sites, so upgrading models later is a one-line env change, not a code change. Sonnet is the right tier here: classification and analytics are short, well-structured tasks (not worth Opus-level cost), and the AI Assistant's tool-calling needs solid instruction-following, which Sonnet handles well. Nothing in this app needs frontier reasoning depth.

## The three call sites, and what "done" means for each

### 1. Reply classification ([`applyClassification.ts`](../backend/src/services/classification/applyClassification.ts))

Uses **forced tool use** (`tool_choice: {type:"tool", name:"classify_reply"}`) — Claude *must* return a structured `{category, confidence, extractedDate?, reasoning}` object, never freeform prose. This is deliberate: this call site feeds directly into state changes (marking someone Excluded, Opted Out, etc.), so the output has to be machine-parseable every time, not "usually well-formatted text."

**Confidence gate**: anything below `AI_CONFIDENCE_THRESHOLD` (default `0.7`, env-configurable) or classified `UNCLEAR` never auto-applies — it lands in the `needsReview` queue instead (Step 3 §6, Step 7's "confidence-gated, everywhere" principle). This threshold is a judgment call with no ground truth yet; **0.7 is a reasonable starting point, not a validated number** — Step 11's testing pass should include a batch of real (or realistic sample) replies to see whether it's too strict (too much manual review) or too loose (wrong auto-actions), and the number is one env var away from tuning without a redeploy of code.

### 2. Analytics summaries ([`analyticsService.ts`](../backend/src/services/analytics/analyticsService.ts))

Also forced tool use (`submit_analytics`), fed aggregate stats plus up to 20 recent reply bodies as raw text. Deliberately capped at 20 replies — enough for Claude to spot a real pattern ("several people cite scheduling conflicts") without the prompt growing unbounded as a training accumulates hundreds of replies over time.

### 3. AI Assistant ([`assistantService.ts`](../backend/src/services/assistant/assistantService.ts))

Uses **auto tool choice** (`tool_choice: {type:"auto"}`), unlike the other two — the assistant needs to be able to *either* call a tool *or* just respond in plain text (e.g. to ask a clarifying question when a name is ambiguous, per [`nameResolver.ts`](../backend/src/services/assistant/nameResolver.ts)). Forcing a tool call here would make "I don't understand" or "which John did you mean?" impossible to express.

Write-tool calls never execute inline — they come back as a `pendingAction` with a signed token, executed only via a separate `/assistant/confirm` call (Step 7's design, unchanged). Read-tool calls execute immediately and get a second Claude round-trip to phrase the final answer in natural language from the raw tool result.

## Failure behavior (documenting what already happens, not new code)

If the Anthropic API errors (rate limit, transient network issue) during a scheduler tick:
- **Reply classification**: the failing `EmailReply` row was already created via `upsert` before classification runs, but stays with `processedAt: null`. `jobs/tick.ts` catches the error per-training and logs it; that training's tick simply ends early for this cycle. Next tick re-finds the same unprocessed reply (the upsert's `update: {}` branch is a no-op on an existing row) and retries classification — so a transient failure delays processing by one tick interval rather than losing or duplicating anything.
- **Reminder sending in the same tick**: since `checkRepliesForTraining` runs before `runTickForTraining` in the same try block, a classification failure means that training's reminders also wait until the next tick. Given tick frequency is minutes (Cloud Scheduler, Step 1 §5), this is a short delay, not a missed reminder.
- **Analytics generation**: `getLatestSnapshot` falls back to `refreshSnapshot` only when no snapshot exists yet; a failed refresh call surfaces as a normal API error to the admin (they see "couldn't load analytics," can retry via the Refresh button) rather than silently showing stale or fabricated data.

No retry/backoff logic was added beyond this natural next-tick retry — deliberately, since Cloud Scheduler already provides a steady retry cadence and adding a second retry mechanism on top would be complexity without much benefit at this scale.

## What's NOT done here (flagged, not silently skipped)

- No prompt evaluation harness / golden test set for classification accuracy — Step 11 should include at least a small set of realistic sample replies run through `classifyReply` to sanity-check the confidence threshold before this goes live with real participants.
- No token/cost monitoring or budget alerting — worth adding once real usage volume is known, not before.

---
**Next step (pending your approval):** Step 11 — Testing (a plan that accounts for this environment having no local runtime — tests need to run in CI or on a real machine).
