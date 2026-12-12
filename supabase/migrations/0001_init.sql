-- Piece 1: persistence for the client-call follow-up tool.
-- One table holds every call: pasted (manual) and Fathom-ingested, including
-- the raw notes, the model's package, the coverage report, and Nelson's edits.
-- Run this once in the Supabase SQL editor.

create extension if not exists "pgcrypto"; -- for gen_random_uuid()

create table if not exists calls (
  id             uuid primary key default gen_random_uuid(),
  recording_id   text,                              -- Fathom dedupe key; NULL for manual
  source         text not null default 'manual',    -- 'manual' | 'fathom'
  title          text,
  call_date      text,
  raw_notes      text not null,                     -- pasted notes, or flattened transcript
  status         text not null default 'pending',   -- 'pending' | 'processed' | 'error'
  error          text,
  package        jsonb,                             -- original model output (FollowUpPackage)
  coverage       jsonb,                             -- CoverageReport for the effective package
  edited_package jsonb,                             -- Nelson's edits; falls back to package
  created_at     timestamptz not null default now()
);

-- Dedupe Fathom re-deliveries on recording_id. Postgres treats multiple NULLs
-- as distinct, so manual rows (recording_id NULL) never collide; two Fathom
-- deliveries of the same recording_id do.
create unique index if not exists calls_recording_id_key
  on calls (recording_id)
  where recording_id is not null;

-- Newest-first listing.
create index if not exists calls_created_at_idx on calls (created_at desc);

-- Lock the table down. The server uses the service-role key, which bypasses
-- RLS; with RLS enabled and no policies, the anon/public key can't read or
-- write. Nothing but the server should ever touch this table.
alter table calls enable row level security;
