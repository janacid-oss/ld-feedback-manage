# L&D Feedback Manager — System Architecture (Step 1)

## 1. Goals & non-goals

**Goals**
- Automate: track attendance → poll Google Form responses → send reminders → stop on submission → classify replies with Claude → surface analytics + a chat assistant.
- Google-native: Sign-In, Sheets, Gmail, Drive. No Google Apps Script (logic lives in our own backend, not in Script).
- Multiple trainings running concurrently, each with its own schedule/config.

**Non-goals (v1)**
- Not replacing Google Forms as the feedback collection UI — we only *read* its response sheet.
- Not building a generic email marketing platform — reminder logic is purpose-built for this workflow.
- Not multi-tenant across organizations — single Workspace domain, internal tool.

## 2. Why this can't be a single static HTML file

Unlike the earlier Learnlytics dashboard (offline, single-file, no backend), this app **requires a persistent server**, because:
- Reminders must fire on a schedule even when no one has the page open.
- Gmail send/read and Sheets polling need server-held credentials (a service account), never exposed to the browser.
- Claude classification of inbound replies happens server-side, triggered by a scheduler, not a user click.

So this needs real hosting: a **Render Web Service** (backend + scheduler target) + **Render Postgres** (database) + a **Render Cron Job** (the clock).

> **Hosting note (updated after Step 12):** this section originally specified Google Cloud Run/Cloud SQL/Cloud Scheduler — a reasonable default since the app talks to Google Workspace APIs anyway. The owner opted for Render instead once actually deploying, for a friendlier dashboard-driven setup over Cloud Shell/gcloud commands. The Google Workspace integrations (Sheets/Gmail/Drive/Sign-In, §4.6-4.9) are **unaffected** — those are Google APIs regardless of where the server itself runs, and still need the Google Cloud Console credential setup in Step 9. The original GCP plan is preserved at `docs/12-deployment-gcp-cloud-run-alternative.md` in case that path is revisited.

## 3. High-level architecture

```mermaid
flowchart TB
    subgraph Client
        FE[React SPA<br/>Dashboard / Create Training / Participants / Reports / AI Chat]
    end

    subgraph Render["Render"]
        LB[Web Service<br/>Node.js + TypeScript]
        DB[(Render Postgres)]
        SCHED[Cron Job<br/>fires every N minutes]
        SECRETS[Render environment variables<br/>service account key, Claude API key — encrypted at rest]
    end

    subgraph Google Workspace APIs
        SHEETS[Sheets API<br/>read form responses]
        GMAIL[Gmail API<br/>send reminders / read replies]
        DRIVE[Drive API<br/>store uploaded CSV/report exports]
        OAUTH[Google Identity Services<br/>Sign-In]
    end

    CLAUDE[Anthropic Claude API<br/>reply classification, analytics, chat]

    FE <-->|HTTPS REST + session cookie| LB
    LB <--> DB
    LB --> SECRETS
    SCHED -->|shared-secret POST /internal/tick| LB
    LB <--> SHEETS
    LB <--> GMAIL
    LB <--> DRIVE
    FE <-->|Sign-in token| OAUTH
    OAUTH -->|verify ID token| LB
    LB <--> CLAUDE
```

**One service, two roles.** The same Web Service container serves the REST API *and* exposes an internal `/internal/tick` endpoint that the Cron Job calls. There's no separate "worker" process in v1 — this is the seam to split out later if load grows (see §9).

## 4. Components

### 4.1 Frontend
- **React + TypeScript + Vite**, Tailwind CSS, a small component library (shadcn/ui) for cards/tables/dialogs, Recharts for charts.
- Talks to the backend only via REST (`/api/*`), authenticated with an httpOnly session cookie (not raw Google tokens).
- Views map directly to the feature list: Dashboard, Create Training wizard, Training detail (Participants tab, Reminders tab, AI Analytics tab), Reports, AI Assistant chat panel.

### 4.2 Backend
- **Node.js + TypeScript**, Express (or Fastify) for REST routes, Prisma as the ORM.
- Layers: `routes/` (HTTP) → `services/` (business logic: reminder engine, classification, analytics) → `integrations/` (Google APIs, Claude) → `db/` (Prisma models).
- Runs as one Render Web Service, stateless (all state in Postgres) — Render can scale this to multiple instances later without code changes, since nothing is held in memory between requests.

### 4.3 Database — PostgreSQL (Render Postgres)
- Source of truth for trainings, participants, reminders sent, email replies, AI classifications, audit log.
- Chosen over Firestore because the domain is heavily relational (training → participants → reminders → replies) and needs transactional updates (e.g., "mark submitted AND cancel pending reminder" atomically). Full schema is Step 2.

### 4.4 Authentication — Google Sign-In
- Frontend uses Google Identity Services to get an ID token.
- Backend verifies the token's signature and audience, **and checks the `hd` (hosted domain) claim matches the company Workspace domain** — this is the access control boundary (anyone with a company Google account can sign in; nothing is public).
- On success, backend issues its own short-lived session (httpOnly, secure cookie, signed JWT or DB-backed session — decided in Step 7). We never store or forward the raw Google ID token as our session credential.
- Roles: v1 has one role (L&D admin) since this is an internal tool for the L&D team, not participants. Participants never log in — they only interact via the Google Form and email replies.

### 4.5 Scheduler — Render Cron Job
- A single Render Cron Job fires every 15 minutes (configurable), calling `POST /internal/tick` on the Web Service with a shared-secret bearer token (`INTERNAL_TICK_SECRET`) that the endpoint checks in constant time (so only the cron job, not the public internet, can trigger it — see `backend/src/middleware/internalAuth.ts`).
- The tick handler loops over all `RUNNING` trainings and, for each, runs the **reminder engine** pass (§5) and the **reply-check** pass (§6). Work is done sequentially per training in v1; see §9 for the scaling seam.

### 4.6 Google Sheets integration
- Each training stores the **Form Response Sheet URL** (given at creation) — we parse out the spreadsheet ID.
- We do **not** call the Google Forms API for responses. Every Google Form has a linked response spreadsheet, and reading that via the Sheets API (`spreadsheets.values.get`) is simpler, doesn't require the more restrictive Forms API scopes, and is what the user already gave us the URL for.
- On each poll: read all rows, find the email column by header name (Google Forms auto-adds "Email Address" when email collection is on — with a manual fallback mapping picked at training-creation time if headers vary), and diff those emails against the participant list.
- Read-only scope (`spreadsheets.readonly`) — we never write to the user's form response sheet.

### 4.7 Gmail integration
- Uses a **Workspace service account with domain-wide delegation**, impersonating a shared mailbox (e.g. `learning@latentview.com`) so reminder emails come from the L&D team's address, not a personal account. Requires a one-time Workspace admin step (documented in Step 9).
- **Sending**: `gmail.send` scope, one email per due participant, per training's custom template with merge fields (`{{name}}`, `{{training_name}}`, `{{form_link}}`, `{{deadline}}`).
- **Reading replies**: `gmail.readonly` (or `gmail.modify` if we want to auto-label processed threads). We thread every reminder with a consistent `Message-ID`/subject so replies can be matched back to (training, participant) via `In-Reply-To`/`References` headers or a per-participant reply tag in the subject line. New replies found on each tick are handed to Claude for classification (§6), then archived/labeled so they aren't reprocessed.

### 4.8 Google Drive integration
- Used for two things: (1) storing the uploaded participant CSV/Excel as a durable record per training, (2) storing generated report exports (PDF/CSV) so they can be shared via a Drive link instead of only downloaded once.

### 4.9 Claude (Anthropic API) integration
Three distinct call sites, all server-side:
1. **Reply classification** (§6) — structured output (tool-use / forced JSON schema) classifying a reply into `{delayed, excluded, opted_out, claims_completed, unclear}` plus extracted fields (e.g. a resolved date for "tomorrow").
2. **AI Analytics** — a scheduled or on-demand summarization call over aggregated stats (completion %, reminder counts, reply themes) producing the human-readable insights shown in the Analytics tab and Reports.
3. **AI Assistant chat** — Claude with **tool calling** against our own internal service functions (`get_pending_participants`, `pause_reminders`, `extend_deadline`, `summarize_training`, etc.), so natural-language admin commands actually execute backend actions rather than just describing them.

## 5. Reminder engine — data flow

```mermaid
sequenceDiagram
    participant Sched as Render Cron Job
    participant API as Backend (tick handler)
    participant Sheets as Google Sheets API
    participant DB as Postgres
    participant Gmail as Gmail API

    Sched->>API: POST /internal/tick
    loop each RUNNING training
        API->>Sheets: read response sheet
        Sheets-->>API: rows (emails + timestamps)
        API->>DB: diff vs participants, mark newly submitted as Completed
        API->>DB: find participants still Pending/Delayed and due for a reminder
        alt due participants exist
            API->>Gmail: send templated reminder(s)
            API->>DB: increment reminder_count, set last_reminder_at, log reminder
        end
        API->>DB: check stop conditions (max reminders / end date) → mark Delayed/stalled as needed
    end
```

Stop conditions checked every tick, per participant: already `Completed`/`OptedOut`/`Excluded`/`InvalidEmail` → skip; reminder count ≥ max → stop; past configured end date → stop; otherwise due if `now >= last_reminder_at + frequency` (or `now >= reminder_start` for the first one).

## 6. AI reply-handling — data flow

```mermaid
sequenceDiagram
    participant API as Backend (tick handler)
    participant Gmail as Gmail API
    participant Claude as Claude API
    participant Sheets as Google Sheets API
    participant DB as Postgres

    API->>Gmail: list new messages in reminder threads since last check
    Gmail-->>API: reply bodies + sender + thread ref
    API->>Claude: classify(reply text, participant/training context)
    Claude-->>API: {category, extracted_date?, confidence}
    alt category = claims_completed
        API->>Sheets: re-check response sheet for this email
        alt found
            API->>DB: mark Completed
        else not found
            API->>Gmail: send "please verify the email you used" reply
        end
    else category = delayed
        API->>DB: mark Delayed, schedule next reminder at extracted_date
    else category = excluded / opted_out
        API->>DB: mark Excluded/OptedOut, stop reminders
    else unclear
        API->>DB: flag for manual review in dashboard
    end
```

Low-confidence classifications are never auto-applied silently — they land in a "needs review" queue visible on the dashboard rather than mutating participant state on a guess.

## 7. Tech stack summary

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite + Tailwind | Fast to build, typed, easy to keep consistent with backend types |
| Backend | Node.js + TypeScript + Express | Same language as frontend; first-class Google API + Anthropic SDKs |
| ORM | Prisma | Type-safe schema/migrations, pairs well with TS |
| Database | PostgreSQL (Render Postgres) | Relational integrity for training→participant→reminder chains |
| Hosting | Render Web Service | Dashboard-driven deploys, no CLI required, easy for a small team to operate |
| Scheduler | Render Cron Job | Runs the same Docker image on a schedule, no extra infra |
| Secrets | Render environment variables (encrypted at rest) | Service account keys / API keys never in code or env files in plaintext |
| Auth | Google Identity Services + backend session | Google-native sign-in, org-restricted |
| AI | Anthropic Claude API (Messages API, tool use) | Classification, analytics, assistant |

## 8. Security notes (carried through every later module)

- Service account key for Gmail/Sheets/Drive lives only in Render's encrypted environment variables, injected at runtime — never committed.
- `/internal/tick` is not usable without the shared secret — checked in constant time server-side (`internalAuth.ts`) so a timing attack can't leak it byte-by-byte.
- Sign-in restricted to the company's Workspace domain via the `hd` claim.
- Uploaded participant files (with names/emails) are personal data — stored in Drive under a restricted folder and in Postgres; no data goes to Claude except what's needed for classification/analytics (reply text, aggregate stats), never full participant lists.
- Reminder emails and replies are logged for audit but reply *bodies* are only retained as long as needed for classification (configurable retention — flagged as an open item, see below).

## 9. Scaling seam (explicitly deferred, not built now)

If training volume grows large: split the tick handler's per-training work into a real job queue (e.g. BullMQ + Redis, or a Render **Background Worker** service pulling from a queue table) instead of one sequential loop, so Gmail/Sheets rate limits and slow trainings don't delay others. The service/DB layer is written so this split doesn't require a schema change — just moving the loop body into an enqueued task handler.

## 10. Open items / assumptions to confirm before Step 2

1. Assuming a **shared mailbox** (e.g. `learning@company.com`) sends reminders, via domain-wide delegation — confirm this address exists or should be created.
2. Assuming Google Forms are configured to **collect respondent email addresses** (needed to match against the participant list) — if not, matching would have to fall back to name-matching, which is far less reliable.
3. Reply-body retention period for privacy/compliance — not specified yet, defaulting to "keep indefinitely for audit" unless you want a shorter window.
4. Confirmed scope: **L&D team members are the only logged-in users**; participants never authenticate, they're only ever an email address being tracked.

---
**Next step (pending your approval):** Step 2 — Database schema (Prisma models for Training, Participant, Reminder, EmailReply, AIClassification, User, AuditLog).
