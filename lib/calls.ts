import "server-only";
import { getDb } from "./db";
import type { FollowUpPackage } from "./schema";
import type { CoverageReport } from "./coverage";

// Typed access to the `calls` table. The row mirrors supabase/migrations/0001_init.sql.

export type CallSource = "manual" | "fathom";
export type CallStatus = "pending" | "processed" | "error";

export interface CallRow {
  id: string;
  recording_id: string | null;
  source: CallSource;
  title: string | null;
  call_date: string | null;
  raw_notes: string;
  status: CallStatus;
  error: string | null;
  package: FollowUpPackage | null;
  coverage: CoverageReport | null;
  edited_package: FollowUpPackage | null;
  created_at: string;
}

// Lightweight shape for the saved-calls list — no heavy jsonb payloads.
export interface CallSummary {
  id: string;
  source: CallSource;
  title: string | null;
  call_date: string | null;
  status: CallStatus;
  created_at: string;
}

const TABLE = "calls";

export async function createCall(input: {
  source: CallSource;
  recording_id?: string | null;
  title?: string | null;
  call_date?: string | null;
  raw_notes: string;
  status?: CallStatus;
}): Promise<CallRow> {
  const { data, error } = await getDb()
    .from(TABLE)
    .insert({
      source: input.source,
      recording_id: input.recording_id ?? null,
      title: input.title ?? null,
      call_date: input.call_date ?? null,
      raw_notes: input.raw_notes,
      status: input.status ?? "pending",
    })
    .select()
    .single();
  if (error) throw new Error(`createCall failed: ${error.message}`);
  return data as CallRow;
}

// A human title from the model's meeting block: "Client — date". Used when a
// row has no title yet (manual pastes always; Fathom falls back to this if the
// payload had no meeting_title).
export function deriveTitle(pkg: FollowUpPackage): string | null {
  const client = pkg.meeting?.client?.trim();
  const date = pkg.meeting?.call_date?.trim();
  if (!client && !date) return null;
  if (client && date) return `${client} — ${date}`;
  return client || date || null;
}

export async function setProcessed(
  id: string,
  pkg: FollowUpPackage,
  coverage: CoverageReport,
  title?: string | null,
): Promise<CallRow> {
  const update: Record<string, unknown> = {
    status: "processed",
    error: null,
    package: pkg,
    coverage,
  };
  // Only overwrite the title when the caller supplies one (manual pastes, and
  // Fathom rows that had no meeting_title). Passing undefined leaves it.
  if (title !== undefined && title !== null) update.title = title;

  const { data, error } = await getDb()
    .from(TABLE)
    .update(update)
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(`setProcessed failed: ${error.message}`);
  return data as CallRow;
}

export async function setError(id: string, message: string): Promise<void> {
  const { error } = await getDb()
    .from(TABLE)
    .update({ status: "error", error: message })
    .eq("id", id);
  if (error) throw new Error(`setError failed: ${error.message}`);
}

// Fathom ingest: capture a transcript as a pending row, keyed on recording_id.
// Returns the row to process, or null when a row for this recording_id is
// already `processed` (first delivery wins — never clobber a processed/edited
// call on a re-delivery). A still-pending/error row for the same recording_id
// is re-captured (raw_notes/metadata refreshed, status reset to pending).
export async function upsertFathomPending(input: {
  recording_id: string;
  title: string | null;
  call_date: string | null;
  raw_notes: string;
}): Promise<CallRow | null> {
  const db = getDb();

  const { data: existing, error: selErr } = await db
    .from(TABLE)
    .select()
    .eq("recording_id", input.recording_id)
    .maybeSingle();
  if (selErr) throw new Error(`upsertFathomPending select failed: ${selErr.message}`);

  if (existing) {
    const row = existing as CallRow;
    if (row.status === "processed") return null; // first delivery wins

    const { data, error } = await db
      .from(TABLE)
      .update({
        title: input.title,
        call_date: input.call_date,
        raw_notes: input.raw_notes,
        status: "pending",
        error: null,
      })
      .eq("id", row.id)
      .select()
      .single();
    if (error) throw new Error(`upsertFathomPending update failed: ${error.message}`);
    return data as CallRow;
  }

  const { data, error } = await db
    .from(TABLE)
    .insert({
      source: "fathom",
      recording_id: input.recording_id,
      title: input.title,
      call_date: input.call_date,
      raw_notes: input.raw_notes,
      status: "pending",
    })
    .select()
    .single();
  if (error) throw new Error(`upsertFathomPending insert failed: ${error.message}`);
  return data as CallRow;
}

export async function getCall(id: string): Promise<CallRow | null> {
  const { data, error } = await getDb()
    .from(TABLE)
    .select()
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`getCall failed: ${error.message}`);
  return (data as CallRow) ?? null;
}

export async function listCalls(): Promise<CallSummary[]> {
  const { data, error } = await getDb()
    .from(TABLE)
    .select("id, source, title, call_date, status, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listCalls failed: ${error.message}`);
  return (data as CallSummary[]) ?? [];
}

// Persist Nelson's edited package. Coverage is recomputed against raw_notes so
// the stored coverage always matches the effective (edited) package.
export async function saveEdits(
  id: string,
  edited: FollowUpPackage,
  coverage: CoverageReport,
): Promise<CallRow> {
  const { data, error } = await getDb()
    .from(TABLE)
    .update({ edited_package: edited, coverage })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(`saveEdits failed: ${error.message}`);
  return data as CallRow;
}

// Clear edits, reverting to the original model output. Recompute coverage
// against the original package.
export async function revertEdits(
  id: string,
  coverage: CoverageReport,
): Promise<CallRow> {
  const { data, error } = await getDb()
    .from(TABLE)
    .update({ edited_package: null, coverage })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(`revertEdits failed: ${error.message}`);
  return data as CallRow;
}

// The effective package the UI should show: Nelson's edits if present, else the
// original model output.
export function effectivePackage(row: CallRow): FollowUpPackage | null {
  return row.edited_package ?? row.package;
}
