# Deployment — Google Cloud Run alternative (not the current plan)

> **This is not what's currently being followed.** The owner chose Render for hosting (friendlier dashboard, no CLI) — see [`docs/12-deployment.md`](12-deployment.md) for the live plan. This file is kept as a reference in case the GCP path is revisited later (e.g. if the org standardizes on Google Cloud, or Render's free/low tiers stop fitting). It also assumes `INTERNAL_TICK_AUDIENCE` + Google OIDC verification, which the code no longer has — `backend/src/middleware/internalAuth.ts` now uses a simple shared secret instead. Reviving this path would mean re-adding OIDC verification.

Everything below runs in **Google Cloud Shell** (console.cloud.google.com → `>_`). Assumes a GCP project, APIs enabled, service account, and OAuth client already exist (Step 9 covers the Google credential setup either way, independent of hosting choice).

Set these once at the top of your Cloud Shell session — every command below reuses them:

```bash
export PROJECT_ID=ldfm-prod
export REGION=us-central1
gcloud config set project $PROJECT_ID
```

## 12.1 Get the code into Cloud Shell

This project isn't in git yet. Easiest path: zip the `ld-feedback-manager` folder, use Cloud Shell's **Upload** button (the ⋮ menu in the Cloud Shell toolbar), then:

```bash
unzip ld-feedback-manager.zip -d ~/ldfm
cd ~/ldfm
```

(If you'd rather use git: `git init`, commit, push to a repo you control, then `git clone` it into Cloud Shell instead.)

## 12.2 Cloud SQL (Postgres)

```bash
gcloud sql instances create ldfm-db \
  --database-version=POSTGRES_15 \
  --tier=db-f1-micro \
  --region=$REGION \
  --storage-auto-increase

gcloud sql databases create ldfm --instance=ldfm-db

gcloud sql users set-password postgres --instance=ldfm-db --password="$(openssl rand -base64 24)"
# ^ save that password somewhere — you'll need it for DATABASE_URL below.
```

`db-f1-micro` is the smallest tier — plenty for an internal tool at the scale Step 1 assumed; resize later if needed (`gcloud sql instances patch ldfm-db --tier=...`).

## 12.3 Secrets

```bash
echo -n "$(openssl rand -base64 32)" | gcloud secrets create session-secret --data-file=-
echo -n "PASTE_ANTHROPIC_API_KEY" | gcloud secrets create anthropic-api-key --data-file=-
echo -n "PASTE_BASE64_SERVICE_ACCOUNT_KEY_FROM_STEP_9.4" | gcloud secrets create google-sa-key --data-file=-
echo -n "postgresql://postgres:PASTE_PASSWORD_FROM_12.2@localhost/ldfm?host=/cloudsql/$PROJECT_ID:$REGION:ldfm-db" | gcloud secrets create database-url --data-file=-
```

## 12.4 Build and push the image

```bash
gcloud artifacts repositories create ldfm-images --repository-format=docker --location=$REGION

gcloud builds submit --tag $REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app \
  --substitutions=_GOOGLE_CLIENT_ID="PASTE_OAUTH_CLIENT_ID_FROM_STEP_9.3" \
  . # run from the ld-feedback-manager root, where the Dockerfile lives
```

If `--substitutions` doesn't thread through to the Dockerfile's `ARG` in your Cloud Build setup, build with plain Docker instead:

```bash
docker build -t $REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app \
  --build-arg VITE_GOOGLE_CLIENT_ID="PASTE_OAUTH_CLIENT_ID_FROM_STEP_9.3" .
gcloud auth configure-docker $REGION-docker.pkg.dev
docker push $REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app
```

## 12.5 First deploy (to get a URL)

`INTERNAL_TICK_AUDIENCE` needs the Cloud Run URL, which doesn't exist until after the first deploy — so this first deploy uses a placeholder and gets redeployed once in 12.7.

```bash
gcloud run deploy ldfm-backend \
  --image=$REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app \
  --region=$REGION \
  --allow-unauthenticated \
  --add-cloudsql-instances=$PROJECT_ID:$REGION:ldfm-db \
  --set-secrets="SESSION_SECRET=session-secret:latest,ANTHROPIC_API_KEY=anthropic-api-key:latest,GOOGLE_SERVICE_ACCOUNT_KEY_BASE64=google-sa-key:latest,DATABASE_URL=database-url:latest" \
  --set-env-vars="GOOGLE_OAUTH_CLIENT_ID=PASTE_FROM_9.3,ALLOWED_WORKSPACE_DOMAIN=yourcompany.com,GMAIL_SENDER_EMAIL=learning@yourcompany.com,DRIVE_ROOT_FOLDER_ID=PASTE_FROM_9.7,CLAUDE_MODEL=claude-sonnet-4-6,AI_CONFIDENCE_THRESHOLD=0.7,FRONTEND_ORIGIN=placeholder,INTERNAL_TICK_AUDIENCE=placeholder"
```

Note the URL it prints (`https://ldfm-backend-xxxxx-uc.a.run.app`).

## 12.6 Run database migrations against Cloud SQL

Migrations run from Cloud Shell, connecting through the **Cloud SQL Auth Proxy** rather than opening the instance to the internet:

```bash
wget https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.14.0/cloud-sql-proxy.linux.amd64 -O cloud-sql-proxy
chmod +x cloud-sql-proxy
./cloud-sql-proxy $PROJECT_ID:$REGION:ldfm-db &

cd ~/ldfm/backend
npm install
DATABASE_URL="postgresql://postgres:PASTE_PASSWORD_FROM_12.2@127.0.0.1:5432/ldfm" npm run prisma:migrate
```

(`npm run prisma:migrate` runs `prisma migrate deploy` — applies existing migrations. The very first time, generate them with `prisma migrate dev --name init` against this same `DATABASE_URL` instead, then commit the generated `backend/prisma/migrations/` folder so `migrate deploy` has something to apply on every future deploy.)

## 12.7 Second deploy — real URL + frontend origin

```bash
export RUN_URL=https://ldfm-backend-xxxxx-uc.a.run.app  # the URL from 12.5

gcloud run deploy ldfm-backend \
  --image=$REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app \
  --region=$REGION \
  --update-env-vars="FRONTEND_ORIGIN=$RUN_URL,INTERNAL_TICK_AUDIENCE=$RUN_URL/internal/tick"
```

Also go back to Step 9.3's OAuth client and add `$RUN_URL` to **Authorized JavaScript origins** — Google Sign-In will reject the real deployed URL otherwise.

## 12.8 Cloud Scheduler → /internal/tick

The scheduler needs its own service account to mint the OIDC token `requireInternalOidc` checks for:

```bash
gcloud iam service-accounts create ldfm-scheduler --display-name="LDFM Cloud Scheduler invoker"

gcloud run services add-iam-policy-binding ldfm-backend \
  --region=$REGION \
  --member="serviceAccount:ldfm-scheduler@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

gcloud scheduler jobs create http ldfm-tick \
  --location=$REGION \
  --schedule="*/15 * * * *" \
  --uri="$RUN_URL/internal/tick" \
  --http-method=POST \
  --oidc-service-account-email="ldfm-scheduler@$PROJECT_ID.iam.gserviceaccount.com" \
  --oidc-token-audience="$RUN_URL/internal/tick"
```

`*/15 * * * *` = every 15 minutes, matching the assumption in docs/01-architecture.md §4.5 — tune as needed.

## 12.9 Smoke test

```bash
curl -X POST -H "Authorization: Bearer $(gcloud auth print-identity-token)" "$RUN_URL/internal/tick"
# expect: {"trainingsProcessed":0,"remindersSent":0,"repliesClassified":0} on an empty DB

curl "$RUN_URL/healthz"   # expect: ok
```

Then open `$RUN_URL` in a browser and run through the [Step 11 manual QA checklist](11-testing.md#manual-qa-checklist-run-once-deployed--step-12).

## Redeploying after a code change

```bash
gcloud builds submit --tag $REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app .
gcloud run deploy ldfm-backend --image=$REGION-docker.pkg.dev/$PROJECT_ID/ldfm-images/app --region=$REGION
```

## What's intentionally left for later, not missing by accident

- **No CI/CD pipeline** (Cloud Build trigger on push) — deliberately manual for now, since there's no git remote yet either. Worth adding once this is past initial rollout and changing more routinely.
- **No autoscaling tuning** — Cloud Run's defaults (scale to zero, 1 concurrent request minimum) are fine for an internal tool; revisit `--min-instances`/`--max-instances` only if cold-start latency becomes annoying for users.
- **No custom domain** — using the raw `*.run.app` URL. Mapping a real subdomain (`ldfm.yourcompany.com`) is a `gcloud run domain-mappings create` command away whenever you're ready, and doesn't require any code changes.
- **Cloud SQL public IP was used above for simplicity of a first deploy** (via the Auth Proxy, not by opening it to the internet) — for a fully locked-down setup, switch to a private IP + VPC connector; not done here to keep this checklist runnable from Cloud Shell without extra networking setup.

---
This completes all 12 steps. See [MEMORY / project docs index] — `docs/01` through `docs/12` are the full record of what was built and why, in build order.
