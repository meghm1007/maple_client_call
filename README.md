# Client call follow-up

Turns raw client-call notes into a complete, tracked follow-up package for a
founder who runs his own calls. The point is that **nothing from a call gets
dropped** — every detail becomes an action item, decision, open question,
standing rule, or context note, and a deterministic coverage check proves it.

Notes arrive two ways: pasted by hand, or automatically from
[Fathom](https://fathom.video) after a call. Either way the result is saved, and
the founder can edit any field and watch coverage re-verify live.

**Emails are always drafts. Nothing is ever sent.**

## How it works

1. Raw notes (pasted) or a Fathom transcript (webhook) go to the Claude API
   using `prompts/system.md` as the system prompt and a JSON schema as the
   output format.
2. The model returns a structured package: meeting, tracker (action items),
   decisions, open questions, standing rules, context notes, and a draft email.
3. A **plain-code coverage check** (`lib/coverage.ts`, no second model call)
   locates each item's `source_quote` in the original notes, marks the covered
   text, and flags anything uncovered as a potential dropped detail (and any
   quote that isn't in the notes as fabricated). This is the trust anchor.
4. Everything is saved to Supabase so it survives refresh and builds a history.

## Setup

### Environment (`.env.local`)

```
ANTHROPIC_API_KEY=sk-ant-...        # server-side only
SUPABASE_URL=...                    # Supabase project URL
SUPABASE_SERVICE_ROLE_KEY=...       # service-role key (server-side only; never shipped to the browser)
FATHOM_WEBHOOK_SECRET=whsec_...     # from the Fathom webhook you register (verifies deliveries)
```

`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are injected automatically when the
Supabase integration is installed via the Vercel Marketplace
(`vercel integration add supabase`).

### Database

Run `supabase/migrations/0001_init.sql` in the Supabase SQL editor. It creates
the `calls` table and enables row-level security — the server uses the
service-role key (which bypasses RLS); the public/anon key can't touch the
table.

### Fathom (automatic ingest)

1. Fathom → **User Settings → API Access** → generate an API key.
2. **Manage → Add Webhook** → Destination URL `https://<your-app>/api/fathom/webhook`.
3. Choose which recordings trigger it; include **transcript** (and summary).
4. Save the webhook's signing secret (`whsec_…`) as `FATHOM_WEBHOOK_SECRET`.

After each call, Fathom POSTs the transcript. The webhook verifies the signature,
saves the transcript immediately (so nothing is lost even if processing fails),
returns `200` fast, then processes it into a package in the background. The
founder opens the app and the finished package is waiting, badged **From Fathom**
vs **Pasted manually**.

## Run locally

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

## What I'd build next

- **Open-items rollup across calls** — a dashboard of every unresolved action
  item and open question across all calls, by client ("what's outstanding at
  Lakeshore?"). Needs per-item status (resolve / carry forward) and dedupe
  across calls. The highest-value compounding feature once there's history.
- **Push approved draft to Gmail Drafts** — one click to drop the approved
  email into the founder's Gmail **Drafts** (via the Gmail API), so he just
  hits send himself. **Still never sends** — it lands in drafts, nowhere else.
  Cost is the Gmail OAuth setup, not the draft call.
