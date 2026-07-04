# UI Wireframes (Step 4)

Interactive low-fidelity wireframe: [`wireframes/index.html`](../wireframes/index.html) — a single static HTML file (no build step, open directly in a browser) with a left nav to switch between the five screens below. Grayscale/dashed-box styling is intentional (wireframe fidelity, not visual design — that comes in Step 8).

## Screens covered

1. **Dashboard** — card grid per training (name, status pill, progress bar, participant/completed/pending/reminder counts), search + status-filter chips, Pause/Resume/Stop/Delete/View actions, "+ Create Training".
2. **Create Training** — 4-step wizard (Basics → Participants → Reminders → Template) with inline step switcher; CSV preview showing detected columns and flagging invalid emails without dropping them; stop-condition field pair (end date OR max count); template editor with merge-field chips and a preview pane; Save Draft / Start Training footer.
3. **Training Detail** — tabs for Participants (filterable/searchable table with status badges), Reminders (chronological log + chart placeholder), AI Analytics (KPI tiles, chart placeholders, AI summary + suggestions, and a "Needs Review" queue for low-confidence AI classifications).
4. **Reports** — training + report-type picker, preview pane, CSV/PDF download, Save to Drive.
5. **AI Assistant** — chat log showing a read query answered inline vs. a write command (pause/extend/exclude) rendered as a confirm-before-execute card, plus quick-prompt chips.

## Notes tying wireframes back to earlier decisions

- The **Participants table status badges** map 1:1 to the `ParticipantStatus` enum from Step 2.
- The **CSV preview flags invalid emails as visible rows**, not silent drops — matches the Create Training flow's validation branch in Step 3 §2.
- The **"Needs Review" panel** on the AI Analytics tab is the UI surface for `AIClassification.needsReview` (Step 2) and the low-confidence branch in Step 3 §6 — nothing auto-applies from an uncertain guess.
- The **AI Assistant's confirm card** for write actions is the UI surface for Step 3 §8's read-vs-write branch.

## Deferred to Step 8 (real frontend)

- Actual chart rendering (Recharts), responsive/mobile breakpoints, empty states, loading/error states, accessibility pass, and visual design system (colors, typography) beyond this grayscale pass.

---
**Next step (pending your approval):** Step 5 — Folder structure (monorepo layout for frontend, backend, schema, docs).
