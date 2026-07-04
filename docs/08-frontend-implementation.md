# Frontend Implementation (Step 8)

Full source under [`frontend/src`](../frontend/src): React 18 + TypeScript + Vite + Tailwind, matching the Step 4 wireframes and consuming the Step 6/7 API. Same caveat as the backend — **not runnable on this machine** (no Node here); needs `npm install && npm run dev` on a machine with Node 20+, or Cloud Shell.

## Structure

- `api/client.ts` + `api/types.ts` — a thin typed fetch wrapper and hand-written types mirroring the backend's OpenAPI schemas (no codegen step added — at this size, keeping the two in sync by hand is simpler than wiring up an OpenAPI-to-TS generator).
- `hooks/` — one file per resource, each wrapping React Query (`useQuery`/`useMutation`) around `api/client`. This is the only state layer — there's no separate Redux/Zustand store, because server data owned by React Query and small page-local UI state (`useState` for wizard step, search text, chat transcript) cover everything needed. `src/state/` (from Step 5's folder plan) stays empty for now — not filling it just to match the original plan when nothing needs it.
- `components/` — `Layout` (sidebar nav + sign-out), `StatusPill`, `ProgressBar`, `ConfirmDialog`, `GoogleSignInButton`.
- `pages/` — one per wireframe screen: `Dashboard`, `CreateTraining`, `TrainingDetail` (tabs inline as sub-components, not separate files — they're small and only used from one place), `Reports`, `Assistant`, plus `Login`.

## Running it

```bash
cd frontend
npm install
cp .env.example .env   # VITE_API_BASE_URL pointing at the backend, VITE_GOOGLE_CLIENT_ID from Step 9
npm run dev             # http://localhost:5173
```

## Notable decisions

**Google Sign-In via the raw Identity Services script**, not an npm wrapper library. `index.html` loads `https://accounts.google.com/gsi/client` directly; `GoogleSignInButton.tsx` calls `window.google.accounts.id.initialize/renderButton`. This is Google's own recommended integration path and avoids a third-party wrapper dependency for something this small — the tradeoff is a hand-written `declare global` type for `window.google` since there's no official npm type package for it.

**No client-side route guarding beyond "is there a user."** `App.tsx` checks `GET /auth/me` once at the root; every actual authorization decision (is this admin allowed to do X) is enforced server-side by `requireSession`/the session cookie, same as always — the frontend check is only there to decide whether to show `Login` or the app shell, not as a security boundary.

**The wizard (`CreateTraining`) doesn't persist step-by-step.** All four steps live in one component's `useState`, submitted together on "Save Draft"/"Start Training" — matching the API design decision (Step 6) that import-preview is stateless and everything commits in one `POST /trainings` call. Refreshing mid-wizard loses progress; acceptable for v1 given the wizard is short, flagged here in case that changes.

**Session cookie is `SameSite=Lax; Secure`.** Works locally because browsers treat `localhost` as a secure context regardless of port, and `localhost:5173`/`localhost:8080` count as "same site" for SameSite purposes (only the registrable domain matters, not the port). **In production this only keeps working if the frontend and backend end up on the same registrable domain.** **Resolved in Step 12**: the backend now serves the built frontend directly from `backend/src/app.ts` (single Cloud Run service, one origin) instead of hosting it separately — see docs/12-deployment.md. No `SameSite=None`/extra CORS needed.

## Deferred (flagged, not hidden)

- No loading skeletons/empty-state polish beyond basic "Loading…" text and empty-list messages.
- No optimistic updates — mutations wait for the server response before the UI reflects a change (React Query refetches on success instead).
- No accessibility audit pass (labels exist, but no full keyboard/screen-reader pass).
- Reports page only offers CSV, matching the backend's v1 scope (PDF returns 501).

---
**Next step (pending your approval):** Step 9 — Google integrations (the actual GCP/Workspace setup: OAuth consent screen, service account, domain-wide delegation, enabling APIs).
