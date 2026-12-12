# Design: Supabase persistence, Fathom auto-ingest, edit + re-verify

Date: 2026-12-12
Status: approved pending human sign-off

## Intent and why

Nelson runs client calls himself. The tool already turns pasted notes into a
tracked follow-up package with a deterministic coverage check. The point of this
work is to make it run **by itself** after every call so nothing has to be
pasted and nothing gets dropped — the transcript arrives from Fathom, becomes a
package automatically, and is saved so Nelson can come back to it. He then edits
the draft and watches coverage re-verify live before he uses it.

Hard rule across everything: **the app only ever produces drafts. It never
sends anything.**

## Goals

- Persist every processed call so results survive refresh and build a per-client
  history (today they vanish on reload).
- Ingest Fathom transcripts automatically via webhook — capture first (never
  drop), then auto-process into a package.
- Let Nelson edit the package (email + items) in the browser and re-run the
  coverage check live on his edits.
- Deploy on Vercel so Nelson can test it himself.

## Non-goals

- No sending of email (draft only — Gmail-draft push is a future idea, #5).
- No user accounts / login (server-only access; see Constraints).
- No open-items rollup across calls yet (future idea #4).
- No realtime/multi-user; this is Nelson's private test deploy.

## Anti-goals (would make this a failure even if it "works")

- Losing a transcript because processing failed. Capture must be durable
  independent of the Claude call succeeding.
- The coverage check becoming advisory or drifting to an LLM call. It stays
  plain, deterministic code — that is the trust anchor.
- Anything that could send an email without Nelson's explicit action.

## Constraints

- Vercel deploy. Supabase is a native Vercel Marketplace integration
  (`vercel integration add supabase`) — auto-provisions the DB and injects env
  vars. Requires Nelson to link his Vercel account + finish the Supabase
  handshake in-browser (I can't do that step).
- `ANTHROPIC_API_KEY` server-side only. Current test key expires ~2 days.
- No login. DB access goes only through server routes using the Supabase
  **service-role key** (never shipped to the browser). Anyone with the URL can
  read — acceptable for a private test deploy.
- Fathom API: base `https://api.fathom.ai/external/v1`, auth `X-Api-Key`.
  Webhook event `new-meeting-content-ready` carries the transcript inline
  (array of `{speaker, text, timestamp}`) plus `calendar_invitees`,
  `meeting_title`, `scheduled_start_time`, `default_summary`, `action_items`.
  Verification: Standard Webhooks HMAC-SHA256 over `${id}.${timestamp}.${body}`,
  headers `webhook-id` / `webhook-timestamp` / `webhook-signature`, secret
  `whsec_…`, 5-minute tolerance.

## Approaches considered

**How a transcript becomes a package (the load-bearing choice):**

- **A — process inline in the webhook handler.** Verify, call Claude (~15s), run
  coverage, insert, return 200. One route, simplest. Rejected: the Claude call
  blows past webhook-sender timeouts; Fathom retries → duplicate packages, and a
  failed call loses the transcript.
- **B — capture-then-process (chosen).** Webhook verifies the signature, writes
  the raw transcript as a `pending` row, returns 200 immediately, then fires a
  background processing step. Nothing is ever lost — the transcript is saved the
  instant it arrives, before any model call. A failed Claude call leaves a
  reprocessable `pending`/`error` row. Matches the product thesis (capture,
  never drop) and avoids retry-duplicates (dedupe on `recording_id`).

Chosen: **B**, with **auto-process on arrival** (Nelson's pick) — after the fast
200, processing kicks off right away so the package is ready when he opens the
app.

**Where edit + re-verify runs:**

- Client-side (chosen). `lib/coverage.ts` is already pure TS with no server
  dependency. Make the package fields editable in the browser and call
  `computeCoverage(rawNotes, editedPackage)` on every change — instant, no round
  trip. Edits persist back to the row via a small save route.

## The how (decided)

### Data model — Supabase, one table `calls`
- `id` uuid pk
- `recording_id` text, unique nullable (Fathom dedupe key; null for manual)
- `source` text: `fathom` | `manual`
- `title` text
- `call_date` text
- `raw_notes` text (pasted notes, or transcript flattened to
  `Speaker: text` lines)
- `status` text: `pending` | `processed` | `error`
- `error` text nullable
- `package` jsonb nullable (model output, FollowUpPackage)
- `coverage` jsonb nullable (CoverageReport)
- `edited_package` jsonb nullable (Nelson's edits; falls back to `package`)
- `created_at` timestamptz default now()

### Piece 1 — persistence (first, committed on its own)
- `lib/db.ts`: server-only Supabase client from the service-role key. Throws if
  env missing; lazy init so `next build` doesn't crash pre-provision.
- `lib/calls.ts`: typed helpers — `createCall`, `setProcessed`, `setError`,
  `saveEdits`, `getCall`, `listCalls`.
- Refactor `/api/process`: still accepts pasted notes, but now inserts a `manual`
  row, runs model + coverage, updates it to `processed`, returns the row id +
  data. Existing paste flow keeps working.
- New routes: `GET /api/calls` (list), `GET /api/calls/[id]` (one).
- UI: home page gains a sidebar/list of saved calls; selecting one loads its
  package + coverage. Paste box still creates new ones.
- SQL migration committed under `supabase/` so the schema is reproducible.

### Piece 2 — Fathom auto-ingest (second, committed on its own)
- `POST /api/fathom/webhook`: read raw body, verify Standard-Webhooks HMAC
  (secret from `FATHOM_WEBHOOK_SECRET`), reject bad/stale signatures with 401.
- On valid delivery: flatten `transcript[]` to `raw_notes`, derive `title` /
  `call_date` / attendees, upsert a `pending` row keyed on `recording_id`
  (idempotent against retries), return 200 fast.
- Then auto-process: invoke the shared processing function (extracted from
  `/api/process`) — model call + coverage — and update the row to `processed`
  (or `error`, transcript preserved for reprocess).
- Reprocess affordance in the UI for `error`/`pending` rows.
- Never calls any Fathom write/send endpoint. Read/receive only.

### Piece 3 — edit + re-verify (third, committed on its own)
- Make tracker items, decisions, questions, and the email editable in the UI.
- On edit, recompute coverage in-browser via `computeCoverage` against the
  original `raw_notes` — the same trusted function, now live.
- `POST /api/calls/[id]/edits` persists `edited_package`. Coverage shown always
  reflects the current (edited) package, so Nelson sees immediately if an edit
  dropped something.
- Email stays labelled draft; copy button unchanged. No send path.

### README
Add a "What I'd build next" section: idea #4 (open-items rollup across calls)
and idea #5 (push approved draft to Gmail Drafts — never send).

## Resolved after builder check (decided — not open)

These were surfaced by a builder review and are now settled.

**Nelson's decisions:**
1. **Auto-process uses `after()` from `next/server`, not a queue.** The webhook
   commits the `pending` row, returns 200, then `after()` runs the model +
   coverage within the route's `maxDuration` (set `export const maxDuration =
   30` on the webhook route to fit the ~15s Claude call). `after()` is
   best-effort (not retried, dies with the function) — acceptable because the
   transcript is already durably saved before it runs. A failed/stuck `pending`
   row is reprocessable via a button (and auto-reprocessed when Nelson opens a
   non-`processed` row). No Vercel Queues/cron for the test deploy.
2. **Re-delivery of an already-`processed` `recording_id` is a no-op.** First
   delivery wins; the webhook upsert never overwrites `package`, `raw_notes`, or
   `edited_package` once a row is `processed`. Protects edited work. (A row still
   `pending`/`error` may be re-captured.)
3. **Reprocess warns before clobbering edits.** Reprocess regenerates `package`
   from the stored transcript; if `edited_package` exists, the UI confirms
   ("this discards your edits") before overwriting.
4. **Original is always kept + a Revert button.** `package` holds the original
   model output; `edited_package` holds Nelson's edits; "revert to original"
   clears `edited_package`. Coverage displayed always reflects the effective
   (edited-or-original) package.

**Builder-settled minor calls:**
- Supabase: `@supabase/supabase-js`, lazy singleton in `lib/db.ts`. Read
  `SUPABASE_URL ?? NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`;
  throw naming the missing var. Never use the anon key. Exact injected var names
  documented in README after Nelson runs the integration.
- Migration: committed `supabase/migrations/0001_init.sql`, run via Supabase SQL
  editor. No CLI dependency.
- Shared `processNotes(rawNotes, today) => { pkg, coverage }` in `lib/process.ts`,
  used by both `/api/process` and the webhook; throws typed errors, each caller
  maps them (route → HTTP, webhook → `error` row).
- `raw_notes` is a single flattened string `"${speaker}: ${text}"` joined by
  `\n`, timestamps dropped — persisted once and passed to BOTH the model and
  `computeCoverage`, so quotes always match.
- DB-read routes forced dynamic (live data); no `'use cache'` on them, so new
  calls and status transitions always show.
- `GET /api/calls/[id]` returns the full row (incl. `raw_notes`); client holds
  it and recomputes coverage synchronously on every edit (no debounce).
- All displayed text fields editable including `source_quote`s (editing a quote
  is how Nelson clears a fabricated/ambiguous flag). Email editable but doesn't
  move coverage (by design — it's derived).
- Webhook security: HMAC-401 only (matches "no login"); `/api/calls/[id]/edits`
  is an open write, acceptable for the private deploy.
- Manual pastes always get `recording_id = NULL` (never empty string).
- Fathom path derives `title = meeting_title`, `call_date =
  scheduled_start_time` (date), attendees from `calendar_invitees`; `today`
  passed to `processNotes` = the meeting date, fallback `new Date()`.

## Left to the builder
- Exact UI layout of the saved-calls list and the inline-edit affordances
  (plain, functional; match current Tailwind style).
- Whether background auto-process is a direct `await`-after-response vs. an
  internal fetch to the processing route — builder picks the simplest that
  returns the 200 before the model call blocks.
- Supabase client library choice (`@supabase/supabase-js`) and migration
  mechanism (committed SQL run via Supabase SQL editor or CLI).
- Dedup/transition details for re-deliveries and reprocessing.
