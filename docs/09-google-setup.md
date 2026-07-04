# Google Workspace / Cloud Setup (Step 9)

This step can't be done for you from here — it requires your Google account and (for one step, 9.5) your Google Workspace **Super Admin**. Everything below is **click-through in the Google Cloud Console** — no terminal, no `gcloud` — since the app itself is hosted on Render (Step 12), not Google Cloud. The one place a file needs converting to text (9.4), tell me the path once it's downloaded and I'll do that conversion for you locally — no need for you to touch a terminal for it either.

## 9.1 Create a Google Cloud project

1. Go to **console.cloud.google.com**, sign in.
2. Click the project dropdown (top left, next to "Google Cloud") → **New Project**.
3. Name it "L&D Feedback Manager" → **Create**. Select it from the dropdown once it's ready.

## 9.2 Enable the required APIs

Go to **APIs & Services → Library**, search for and **Enable** each of these three (search box, click the result, click Enable):

- **Google Sheets API**
- **Gmail API**
- **Google Drive API**

(No need for Cloud Run/Cloud SQL/Cloud Scheduler APIs — those were part of the Google-hosting plan we didn't go with. Render doesn't need anything enabled here.)

## 9.3 OAuth consent screen + Sign-In client

1. **APIs & Services → OAuth consent screen**. User type: **Internal** (restricts sign-in to your Workspace domain automatically — this is what makes the `hd` domain check in [verifyIdToken.ts](../backend/src/integrations/google-auth/verifyIdToken.ts) meaningful).
2. Fill in app name ("L&D Feedback Manager"), support email, save.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**. Application type: **Web application**.
4. Authorized JavaScript origins: add `http://localhost:5173` for now — you'll add the real Render URL here too once Step 12 gives you one.
5. Copy the generated **Client ID** → this is `GOOGLE_OAUTH_CLIENT_ID` (backend env) and `VITE_GOOGLE_CLIENT_ID` (frontend build). Same value, both places.

## 9.4 Service account for Sheets / Gmail / Drive

1. **IAM & Admin → Service Accounts → Create Service Account**.
2. Name it `ldfm-integration`, click through the remaining steps (no project roles need to be granted — access is scoped later via Workspace delegation and per-file sharing, not IAM roles), **Done**.
3. Click into the new service account. Note its **email** (looks like `ldfm-integration@<your-project-id>.iam.gserviceaccount.com`) and its **Unique ID** (a long number, shown right on this page) — you'll need both shortly.
4. Go to the **Keys** tab → **Add Key → Create new key → JSON** → it downloads a `.json` file to your computer.

That JSON file needs to become one base64 text blob for `GOOGLE_SERVICE_ACCOUNT_KEY_BASE64`. **Tell me where it downloaded to (e.g. `C:\Users\you\Downloads\ldfm-prod-xxxx.json`) and I'll convert it for you** — I have local file access on this machine and can produce the base64 string without you needing a terminal. Once I've given you the string, **delete the downloaded JSON file** — it's a long-lived credential, no reason to leave a copy sitting in Downloads once it's safely in Render's environment variables.

## 9.5 Domain-wide delegation for Gmail (needs Workspace Super Admin)

This is what lets the service account send/read mail **as** a shared mailbox instead of a personal inbox — required because there's no other way for a backend service to send Gmail on someone's behalf without a human re-approving an OAuth consent screen periodically.

Send whoever has Super Admin this exact request:

> Please go to **admin.google.com → Security → Access and data control → API controls → Domain-wide delegation → Add new**, and authorize:
> - **Client ID**: `<the Unique ID from 9.4.3>`
> - **OAuth scopes**: `https://www.googleapis.com/auth/gmail.send,https://www.googleapis.com/auth/gmail.readonly`

This grants the service account permission to send/read mail *only when impersonating a specific mailbox it's told to* (via `subject` in [serviceAccountAuth.ts](../backend/src/integrations/google-auth/serviceAccountAuth.ts)) — it does not grant blanket access to every mailbox in the domain by itself. This can happen in parallel with the rest of Step 12 — nothing else is blocked waiting on it except actual reminder sending.

## 9.6 The sending mailbox

Decide or create the shared mailbox reminders will send from — e.g. `learning@yourcompany.com`. It needs to exist as a real Workspace mailbox (a dedicated user account is simplest, since Gmail API impersonation targets one specific mailbox).

Set this as `GMAIL_SENDER_EMAIL`.

## 9.7 Drive root folder

Sheets/Gmail use domain-wide delegation, but **Drive access uses a different, more contained model**: the service account has its own identity and needs the target folder shared with it directly (deliberately — it limits the blast radius to just this one folder rather than every Drive file in the org).

1. In Drive, create a folder — e.g. "L&D Feedback Manager Files".
2. Share it with the service account's email (from 9.4.3) as **Editor**.
3. Open it, copy the folder ID from the URL (`.../folders/<THIS_PART>`) → `DRIVE_ROOT_FOLDER_ID`.

## 9.8 Per-training: share the response sheet

**This is a manual step for whoever sets up each training, not a one-time setup step** — flagging it clearly since it's easy to miss: each Google Form's **response spreadsheet** must be shared with the service account's email (Viewer is enough) before starting that training, or the reminder engine's sheet-read will fail with a permission error on the first tick.

*Known v1 gap:* the Create Training wizard doesn't currently verify the sheet is shared before letting you click "Start Training" — it'll just fail on the first tick instead. A "test connection" check would close this gap; flag if you want it added.

## 9.9 Anthropic API key

Create one at [console.anthropic.com](https://console.anthropic.com) → `ANTHROPIC_API_KEY`.

## 9.10 Summary — where each env var comes from

| Variable | Source |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | 9.3 |
| `ALLOWED_WORKSPACE_DOMAIN` | your Workspace domain, e.g. `yourcompany.com` |
| `GOOGLE_SERVICE_ACCOUNT_KEY_BASE64` | 9.4 (I'll generate this once you give me the downloaded file's path) |
| `GMAIL_SENDER_EMAIL` | 9.6 |
| `DRIVE_ROOT_FOLDER_ID` | 9.7 |
| `ANTHROPIC_API_KEY` | 9.9 |
| `INTERNAL_TICK_SECRET` | generate yourself, or ask me to: `openssl rand -base64 32` |
| `SESSION_SECRET` | same as above |

---
**Next step (pending your approval):** Step 10 — AI integration (this is largely already wired into the backend from Step 7; this step reviews and finalizes the Claude prompts/model choice).
