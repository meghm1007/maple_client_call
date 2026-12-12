import { NextResponse } from "next/server";
import { processNotes, ProcessError } from "@/lib/process";
import { createCall, setProcessed, setError, deriveTitle } from "@/lib/calls";

// Manual paste flow: save a row, run the model + coverage, update the row,
// return the saved call id plus package + coverage. Server-side key only.

export async function POST(req: Request) {
  let notes: string;
  let today: string;
  try {
    const body = await req.json();
    notes = typeof body.notes === "string" ? body.notes : "";
    today =
      typeof body.today === "string" && body.today
        ? body.today
        : new Date().toISOString().slice(0, 10);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!notes.trim()) {
    return NextResponse.json({ error: "No notes provided." }, { status: 400 });
  }

  // Capture first — the row exists before the model call, so a failure leaves a
  // reprocessable record rather than losing the notes.
  const row = await createCall({ source: "manual", raw_notes: notes });

  try {
    const { pkg, coverage } = await processNotes(notes, today);
    // Title manual calls by client + date instead of leaving them "Untitled".
    await setProcessed(row.id, pkg, coverage, deriveTitle(pkg));
    return NextResponse.json({ id: row.id, pkg, coverage });
  } catch (err) {
    const message =
      err instanceof ProcessError ? err.message : "Unexpected error.";
    await setError(row.id, message);
    const status =
      err instanceof ProcessError && err.kind === "refusal" ? 422 : 502;
    return NextResponse.json({ id: row.id, error: message }, { status });
  }
}
