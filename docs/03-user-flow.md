# User Flow (Step 3)

Scope: only L&D admins are logged-in actors (per Step 1 §10.4). Participants never authenticate — they experience this system only as emails landing in their inbox and the Google Form itself.

## 1. Top-level journey (admin)

```mermaid
flowchart LR
    A[Sign in with Google] --> B[Dashboard]
    B -->|Create Training| C[Create Training wizard]
    B -->|Open a training| D[Training detail]
    C -->|Save Draft| B
    C -->|Start Training| D
    D --> E[Participants tab]
    D --> F[Reminders tab]
    D --> G[AI Analytics tab]
    B --> H[Reports]
    B --> I[AI Assistant chat]
```

Sign-in gate: Google Identity Services → backend verifies ID token + `hd` domain claim (Step 1 §4.4) → session cookie issued → redirected to Dashboard. A rejected domain shows "this app is restricted to <company> accounts," no fallback login.

## 2. Create Training wizard

```mermaid
flowchart TD
    Start([Create Training clicked]) --> F1[Enter name, date, form URL, response sheet URL]
    F1 --> F2[Upload participant CSV/Excel]
    F2 --> V1{Sheet has an email column?}
    V1 -->|No| ErrSheet[Block Start; show 'map a column' or fix the form]
    V1 -->|Yes| F3[Set reminder start, frequency, and at least one stop condition]
    F3 --> V2{End date OR max count set?}
    V2 -->|Neither| ErrStop[Block Start: 'set an end date or a reminder limit']
    V2 -->|At least one| F4[Write/edit reminder email template]
    F4 --> Choice{Save Draft or Start Training?}
    Choice -->|Save Draft| Draft[status = DRAFT, nothing scheduled]
    Choice -->|Start Training| Validate{All required fields + participant list valid?}
    Validate -->|No| ErrForm[Inline field errors, stay on wizard]
    Validate -->|Yes| Live[status = RUNNING, participants inserted,\nfirst tick will begin polling/reminders]
    Draft --> End([Back to Dashboard])
    Live --> End
```

CSV/Excel parsing happens client-side-adjacent (uploaded to backend, parsed server-side) with a preview step showing detected columns (Name, Email, Department) before commit — malformed emails are flagged as `INVALID_EMAIL` participants immediately rather than silently dropped, so they're visible and correctable on the Participants tab instead of vanishing.

## 3. Training lifecycle (state machine)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create (Save Draft)
    DRAFT --> RUNNING: Start Training
    RUNNING --> PAUSED: Pause
    PAUSED --> RUNNING: Resume
    RUNNING --> COMPLETED: Stop (manual)
    RUNNING --> COMPLETED: reached end date / max reminders for all participants
    PAUSED --> COMPLETED: Stop (manual)
    DRAFT --> [*]: Delete (soft)
    RUNNING --> [*]: Delete (soft)
    PAUSED --> [*]: Delete (soft)
    COMPLETED --> [*]: Delete (soft)
```

Only `RUNNING` trainings are touched by the scheduler tick (Step 1 §5) — `PAUSED` is a full stop of both Sheets polling and reminder sending (not just reminders), so an admin can freeze a training mid-flight without losing state. `Delete` is available from any status and is soft (Step 2) — it just removes the training from Dashboard/API listings.

## 4. Participant status (state machine)

```mermaid
stateDiagram-v2
    [*] --> PENDING: participant imported
    PENDING --> COMPLETED: found in response sheet
    PENDING --> DELAYED: AI classifies reply as "will submit later"
    DELAYED --> COMPLETED: found in response sheet
    DELAYED --> PENDING: rescheduled reminder becomes due again with no further reply
    PENDING --> OPTED_OUT: AI classifies reply as "stop reminders" (or manual)
    DELAYED --> OPTED_OUT: same
    PENDING --> EXCLUDED: AI classifies reply as "wasn't part of this training" (or manual)
    DELAYED --> EXCLUDED: same
    PENDING --> INVALID_EMAIL: import validation or bounce detected
    OPTED_OUT --> [*]
    EXCLUDED --> [*]
    INVALID_EMAIL --> [*]
    COMPLETED --> [*]
```

`OPTED_OUT`, `EXCLUDED`, `INVALID_EMAIL`, and `COMPLETED` are terminal — none of them are ever reminded again, and the tick handler skips them outright (Step 1 §5). Admins can also force any transition manually from the Participants tab (e.g. correct a wrong AI call), which writes an `AuditLog` entry either way (system-driven or manual).

## 5. Reminder tick — per participant decision (detail behind Step 1 §5's sequence diagram)

```mermaid
flowchart TD
    T[Tick: for each RUNNING training] --> S{Diff response sheet\nvs participant emails}
    S -->|email found & status != COMPLETED| MarkDone[status = COMPLETED, submittedAt set,\nstop future reminders]
    S -->|email not found| Check{status in\nPENDING/DELAYED?}
    Check -->|No terminal status| Skip[skip]
    Check -->|Yes| Stop{Stop condition met?\nmax reminders reached OR past end date}
    Stop -->|Yes| Halt[leave status as-is, no more reminders\n-- surfaced on dashboard as stalled]
    Stop -->|No| Due{now >= nextReminderAt?}
    Due -->|No| Wait[skip until due]
    Due -->|Yes| Send[send templated reminder via Gmail,\nincrement reminderCount, set lastReminderAt,\nnextReminderAt = now + frequency]
```

## 6. AI reply-handling — admin-visible outcomes

Builds on Step 1 §6's technical sequence; this is what the admin actually sees happen:

```mermaid
flowchart TD
    R[New reply detected in reminder thread] --> C[Claude classifies]
    C --> Conf{confidence high enough?}
    Conf -->|No| Review[Lands in 'Needs Review' queue\non Dashboard / Participants tab —\nno status change yet]
    Conf -->|Yes| Cat{category}
    Cat -->|DELAYED| D1[status = DELAYED,\nnextReminderAt = extracted date]
    Cat -->|EXCLUDED| D2[status = EXCLUDED, reminders stop]
    Cat -->|OPTED_OUT| D3[status = OPTED_OUT, reminders stop]
    Cat -->|CLAIMS_COMPLETED| D4{re-check response sheet}
    D4 -->|found| D5[status = COMPLETED]
    D4 -->|not found| D6[auto-reply asking to verify\nthe email used for submission]
    Cat -->|UNCLEAR| Review
```

Every branch writes an `AuditLog` row (`action: "ai_reply.classified"`) with the raw classification attached, so an admin reviewing history always sees *why* a status changed, not just that it did.

## 7. Reports flow

```mermaid
flowchart LR
    RP[Reports screen] --> Pick[Pick training + report type:\nParticipant Status / Pending / Completed /\nReminder History / AI Insights]
    Pick --> Gen[Backend queries DB,\nfor AI Insights also pulls latest AnalyticsSnapshot]
    Gen --> Out{Output}
    Out -->|Download| CSV[CSV/PDF download]
    Out -->|Share| Drive[Also saved to Drive, link shown]
```

## 8. AI Assistant chat flow

```mermaid
flowchart TD
    Msg[Admin types a request] --> Intent[Claude with tool-calling\ninterprets intent against\ninternal tool functions]
    Intent --> Kind{Read or write action?}
    Kind -->|Read\ne.g. 'show pending participants'| Exec1[Execute immediately,\nrender result inline in chat]
    Kind -->|Write\ne.g. 'pause reminders for John',\n'extend by two days'| Confirm[Show a confirmation card:\nwhat will change, for whom]
    Confirm -->|Admin confirms| Exec2[Execute via the same service\nfunctions the REST API uses,\nwrite AuditLog action: 'ai_assistant.*']
    Confirm -->|Admin cancels| Cancel[No change made]
```

Write-actions from chat are never auto-executed on a guess — same principle as reply classification's confidence gate. The assistant calls the *same backend service functions* the REST routes call (not a separate code path), so anything it does is identical in effect to an admin clicking the equivalent button, and shows up in the same audit trail.

## Assumptions carried forward

- "Extend reminders by two days" (an example AI Assistant command) is interpreted as shifting that participant's (or training's) `reminderEndAt`/`nextReminderAt` forward by two days — confirm this matches your intent when we build the assistant's tool definitions in Step 10.
- Bounce detection for `INVALID_EMAIL` (beyond format validation at import) requires reading Gmail delivery-failure notifications — deferred detail to Step 9 (Google integrations), not a blocker here.

---
**Next step (pending your approval):** Step 4 — UI wireframes (Dashboard, Create Training wizard, Training detail tabs, Reports, AI Assistant chat).
