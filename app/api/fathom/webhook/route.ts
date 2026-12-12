import { NextResponse } from "next/server";
import { after } from "next/server";
import { verifyFathomSignature, extractCall, type FathomPayload } from "@/lib/fathom";
import { upsertFathomPending, setProcessed, setError, deriveTitle } from "@/lib/calls";
import { processNotes, ProcessError } from "@/lib/process";

// Fathom new-meeting-content-ready webhook. Verify the signature, capture the
// transcript as a pending row (durable before any model call), return 200 fast,
// then auto-process with after(). Receive/read only — never calls Fathom to
// send or write anything.

// after() runs within the route's maxDuration. Longer Fathom transcripts can
// take more than 30s to process, so give the model call room.
export const maxDuration = 60;

export async function POST(req: Request) {
  // Read the RAW body before any JSON parsing — the signature is over the exact
  // bytes.
  const rawBody = await req.text();

  const verify = verifyFathomSignature(
    rawBody,
    {
      id: req.headers.get("webhook-id"),
      timestamp: req.headers.get("webhook-timestamp"),
      signature: req.headers.get("webhook-signature"),
    },
    process.env.FATHOM_WEBHOOK_SECRET,
  );
  if (!verify.ok) {
    return NextResponse.json(
      { error: `Invalid webhook signature: ${verify.reason}` },
      { status: 401 },
    );
  }

  let payload: FathomPayload;
  try {
    payload = JSON.parse(rawBody) as FathomPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const extracted = extractCall(payload);
  if (!extracted) {
    // Nothing to process (no recording_id or empty transcript). Acknowledge so
    // Fathom doesn't retry.
    return NextResponse.json({ ok: true, skipped: "no transcript" });
  }

  // Capture first. Null means a processed row already exists for this
  // recording_id — a re-delivery; first delivery wins, do nothing.
  const row = await upsertFathomPending(extracted);
  if (!row) {
    return NextResponse.json({ ok: true, deduped: true });
  }

  const rowId = row.id;
  const notes = extracted.raw_notes;
  const today = extracted.call_date ?? new Date().toISOString().slice(0, 10);
  const hadPayloadTitle = !!extracted.title;

  // Process after the response ships. Best-effort: if it fails, the transcript
  // is already saved as pending and can be reprocessed.
  after(async () => {
    try {
      const { pkg, coverage } = await processNotes(notes, today);
      // Keep the Fathom meeting_title if we had one; otherwise title from the
      // package (client + date).
      await setProcessed(
        rowId,
        pkg,
        coverage,
        hadPayloadTitle ? undefined : deriveTitle(pkg),
      );
    } catch (err) {
      const message =
        err instanceof ProcessError ? err.message : "Unexpected error.";
      await setError(rowId, message).catch(() => {});
    }
  });

  return NextResponse.json({ ok: true, id: rowId, status: "pending" });
}
