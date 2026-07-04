# Database Schema (Step 2)

Full schema: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma). This doc explains the design decisions; the Prisma file is the source of truth for fields/types.

## ERD

```mermaid
erDiagram
    USER ||--o{ TRAINING : creates
    USER ||--o{ AUDIT_LOG : performs
    TRAINING ||--o{ PARTICIPANT : has
    TRAINING ||--o{ REMINDER : logs
    TRAINING ||--o{ EMAIL_REPLY : receives
    TRAINING ||--o{ ANALYTICS_SNAPSHOT : generates
    TRAINING ||--o{ AUDIT_LOG : "scoped to"
    PARTICIPANT ||--o{ REMINDER : "sent to"
    PARTICIPANT ||--o{ EMAIL_REPLY : "sent from"
    EMAIL_REPLY ||--o| AI_CLASSIFICATION : classified_by

    USER {
        string id PK
        string googleSub UK
        string email UK
        string name
    }
    TRAINING {
        string id PK
        string name
        enum status
        datetime trainingDate
        string responseSheetId
        datetime reminderStartAt
        int reminderFrequencyValue
        enum reminderFrequencyUnit
        datetime reminderEndAt "nullable"
        int maxReminderCount "nullable"
        datetime deletedAt "nullable, soft delete"
    }
    PARTICIPANT {
        string id PK
        string trainingId FK
        string email
        enum status
        int reminderCount
        datetime nextReminderAt "nullable"
    }
    REMINDER {
        string id PK
        string participantId FK
        datetime sentAt
        string gmailMessageId
    }
    EMAIL_REPLY {
        string id PK
        string participantId FK
        string gmailMessageId UK
        datetime processedAt "nullable"
    }
    AI_CLASSIFICATION {
        string id PK
        string emailReplyId FK,UK
        enum category
        float confidence
        boolean needsReview
    }
    ANALYTICS_SNAPSHOT {
        string id PK
        string trainingId FK
        float completionPercentage
        text summaryText
    }
    AUDIT_LOG {
        string id PK
        string userId FK "nullable"
        string trainingId FK "nullable"
        string action
    }
```

## Design decisions

**Postgres over Firestore.** The domain is relational by nature (training → participants → reminders → replies → classifications) and several operations must be atomic — e.g. "mark a participant Completed AND stop scheduling further reminders" in one transaction. Prisma + Postgres gives real foreign keys, unique constraints, and transactions instead of re-implementing that in application code.

**Dashboard stats are computed, not stored.** "Participants / Feedback Completed / Pending / Reminder Count / Completion %" shown on the Dashboard (feature 1) are derived with aggregate queries over `Participant`/`Reminder` at read time, not duplicated as columns on `Training`. At this scale (small-to-mid internal tool) an aggregate query per training is cheap and avoids the classic bug of cached counters drifting from reality. If this ever becomes a bottleneck, add a materialized view — not a schema change.

**`TrainingStatus` has no explicit `STOPPED`.** The dashboard spec lists three visible statuses (Running/Paused/Completed). The "Stop" action (distinct from "Delete") transitions a training straight to `COMPLETED` — it's a manual early-completion, not a fourth visual state. This is called out as an assumption in Step 1 §10; flag if you want "stopped early" visually distinguished from "ran its full course," which would just mean adding one enum value.

**Soft delete on `Training` (`deletedAt`), not a hard delete.** The dashboard's "Delete" action hides a training from the UI, but hard-deleting would cascade away `Reminder`/`EmailReply`/`AuditLog` history — audit trail should survive a delete. Queries filter `deletedAt IS NULL`; nothing physically removed unless you want a separate "purge" admin action later.

**`Participant.nextReminderAt` is nullable and overridable.** Normally the reminder engine computes "due" from `lastReminderAt + frequency`. But AI reply classification (feature 5) needs to *override* that — "I'll fill it tomorrow" should reschedule to tomorrow specifically, not wait a full frequency interval. Storing an explicit `nextReminderAt` makes both paths (scheduled-by-frequency and rescheduled-by-AI) the same field the tick handler reads.

**`EmailReply` and `AIClassification` are separate models (1:1).** Keeping the raw captured reply distinct from Claude's interpretation of it means: (a) we can re-run classification later (e.g. after a prompt improvement) without losing the original text, and (b) `needsReview` low-confidence cases are visible with their source reply attached, for a human to resolve from the dashboard.

**`AuditLog.action` is a free-text string, not an enum.** Unlike `ParticipantStatus`/`ReplyCategory` (small, fixed, logic-critical sets — worth enum safety), audit actions will keep growing as features are added (dashboard actions, AI Assistant tool calls, manual overrides). A string with a documented vocabulary avoids a schema migration every time a new admin action is added; `detail: Json` carries whatever structured context that action needs.

**`Participant.statusReason` is a plain string, not linked to `AIClassification`.** A participant can be excluded/opted-out either manually (an admin clicks a button) or via AI classification of a reply — `statusReason` captures the "why" either way, while `AIClassification` remains specifically about *replies Claude has seen*, not a general status-change log (that's `AuditLog`'s job).

## Indexes

- `Participant @@unique([trainingId, email])` — the natural key; also what the Sheets-diff step in the reminder engine looks up by.
- `Participant @@index([trainingId, status])` — the Participant Management screen filters heavily by status per training.
- `Reminder`/`EmailReply` indexed by `(trainingId/participantId, time)` — both the tick handler and Reports query "recent activity for X."
- `AIClassification @@index([needsReview])` — the dashboard's "needs review" queue is a direct scan of this.

## Open item carried from Step 1

Reply-body retention (`EmailReply.rawBodyText`) has no automatic expiry yet — still pending your answer from Step 1 §10.3. Easy to add later as a scheduled cleanup job once a retention period is confirmed; not blocking schema design now.

---
**Next step (pending your approval):** Step 3 — User flow (end-to-end flows: create training → monitor → reminder lifecycle → AI reply handling → reports → AI assistant).
