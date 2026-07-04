# Deployment — Render (Step 12)

This is the plan actually being followed (chosen over Google Cloud Run for a friendlier, dashboard-driven setup — see the note in `docs/01-architecture.md` §2). Nearly everything below is clicking through **dashboard.render.com**, not a terminal. The Google Cloud Console steps (Step 9) still apply regardless of hosting choice — that's about credentials, not where the server runs.

## 12.1 Get the code into a Git repository

Render deploys by connecting to a GitHub (or GitLab) repository and auto-building on every push — this also means **every future change gets redeployed automatically**, no manual redeploy step needed once this is set up.

1. Create a free account at **github.com** if you don't have one.
2. Create a new, empty repository (no README/gitignore — just an empty repo), e.g. named `ld-feedback-manager`. Keep it **private** — it'll contain real infrastructure config even though secrets themselves live in Render's env vars, not the repo.
3. Tell me the repository's URL once it's created — I have `git` available on this machine and can commit and push the project for you from here (you'd need to complete a browser sign-in popup for the actual push, since I don't have your GitHub credentials).

## 12.2 Create the database

1. In Render: **New +** → **PostgreSQL**.
2. Name it `ldfm-db`, pick the free or lowest paid tier (fine for an internal tool at this scale), **Create Database**.
3. Once it's up, copy the **Internal Database URL** shown on its page — that's `DATABASE_URL`, used in 12.3. (Internal, not External — the web service talks to it over Render's private network, which is faster and doesn't expose the DB to the internet.)

## 12.3 Create the web service

1. **New +** → **Web Service** → connect the GitHub repo from 12.1.
2. Render will detect the root `Dockerfile` automatically — leave **Environment** as **Docker**.
3. Name it `ldfm`, pick a region close to your team, pick an instance type (free tier is fine to start; it spins down when idle and takes a few seconds to wake up on the next request — acceptable for an internal tool, upgrade later if that delay becomes annoying).
4. **Environment Variables** — add all of these (values from Step 9 and 12.2):

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | Internal Database URL from 12.2 |
   | `SESSION_SECRET` | a random string — ask me to generate one |
   | `INTERNAL_TICK_SECRET` | another random string — ask me to generate one |
   | `GOOGLE_OAUTH_CLIENT_ID` | from Step 9.3 |
   | `ALLOWED_WORKSPACE_DOMAIN` | your Workspace domain |
   | `GOOGLE_SERVICE_ACCOUNT_KEY_BASE64` | from Step 9.4 |
   | `GMAIL_SENDER_EMAIL` | from Step 9.6 |
   | `DRIVE_ROOT_FOLDER_ID` | from Step 9.7 |
   | `ANTHROPIC_API_KEY` | from Step 9.9 |
   | `CLAUDE_MODEL` | `claude-sonnet-4-6` |
   | `AI_CONFIDENCE_THRESHOLD` | `0.7` |
   | `FRONTEND_ORIGIN` | leave blank for now — comes back around in 12.5 |

   Render sets `PORT` for you automatically — don't add it yourself, the app already reads whatever Render provides.

5. Under **Build**, there's an optional **Docker Build Args** section — add `VITE_GOOGLE_CLIENT_ID` there with the same value as `GOOGLE_OAUTH_CLIENT_ID` above (this one gets baked into the frontend at build time, which is why it's a build arg rather than a runtime env var — see the `ARG` line in the root `Dockerfile`).
6. **Create Web Service.** First build takes a few minutes — Render shows live logs. If it fails, paste me the log output and I'll help fix it.

## 12.4 First real check

Once deployed, Render shows a URL like `https://ldfm.onrender.com`. Open it — you should see the actual sign-in screen (not blank, not the wireframe). Don't sign in yet — one more setting first.

## 12.5 Wire up the real URL

1. Back in **Google Cloud Console → APIs & Services → Credentials** → your OAuth client (Step 9.3) → add `https://ldfm.onrender.com` (your real URL) to **Authorized JavaScript origins**.
2. In Render, on the web service → **Environment** → set `FRONTEND_ORIGIN` to that same URL → save (Render redeploys automatically on env var changes).

Now sign in at the real URL with your company Google account.

## 12.6 Cron job for reminders

1. **New +** → **Cron Job**.
2. Connect the **same repository**; Render again detects the Dockerfile.
3. **Schedule**: `*/15 * * * *` (every 15 minutes — matches the assumption in `docs/01-architecture.md` §4.5; adjust later if you want a different cadence).
4. **Command** — override the default with:
   ```
   node -e "fetch(process.env.TICK_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.INTERNAL_TICK_SECRET}}).then(r=>r.text()).then(t=>{console.log(t);process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"
   ```
5. **Environment Variables** for this Cron Job (separate from the web service's):
   - `TICK_URL` = `https://ldfm.onrender.com/internal/tick` (your real URL)
   - `INTERNAL_TICK_SECRET` = the exact same value you set on the web service in 12.3

## 12.7 Smoke test

Trigger the cron job manually the first time (Render's Cron Job page has a "Trigger Run" button) rather than waiting 15 minutes — check its logs show something like `{"trainingsProcessed":0,"remindersSent":0,"repliesClassified":0}` (0s are expected on an empty database).

Then run through the [Step 11 manual QA checklist](11-testing.md#manual-qa-checklist-run-once-deployed--step-12) against the real URL.

## Ongoing: every future change

Once this is set up, updating the app is just: make a code change, push to the GitHub repo, Render rebuilds and redeploys automatically. No manual build/deploy commands going forward.

## What's intentionally deferred, not missing by accident

- **`prisma db push` instead of tracked migrations** — the schema syncs on every boot (`npm run start:prod`, see `Dockerfile`) rather than applying versioned migration files. This is because generating real migration files requires a reachable database, which wasn't available while building this — see the comment in `Dockerfile`. Once someone has local Node + a database connection, switching to tracked migrations (`prisma migrate dev --name init`, commit the generated `backend/prisma/migrations/` folder, then `prisma migrate deploy` on boot instead) is a clean upgrade, not a rewrite.
- **No custom domain** — using the `*.onrender.com` URL. Render supports custom domains under Settings whenever you're ready; no code changes needed.
- **No staging environment** — one web service, one database. Worth adding a second Render environment (same repo, different branch) before this sees heavy real-world use, so changes can be tested before hitting the live team.
- **Free-tier cold starts**: the web service sleeps after ~15 minutes idle on Render's free tier and takes a few seconds to wake on the next request. The Cron Job itself doesn't sleep (it's not a always-on service), so reminders keep firing on schedule regardless — only interactive dashboard use has the wake-up delay. Upgrade the web service's instance type if that's ever annoying.

---
This completes all 12 steps against the actual hosting choice. `docs/01` through `docs/12` (plus `docs/12-deployment-gcp-cloud-run-alternative.md`, kept for reference) are the full record of what was built and why, in build order.
