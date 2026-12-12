import { NextResponse } from "next/server";
import { getCall, setProcessed, setError } from "@/lib/calls";
import { processNotes, ProcessError } from "@/lib/process";

// Re-run the model + coverage on a call's stored raw_notes. Used for stuck
// pending/error rows, and when Nelson deliberately regenerates. Regenerates the
// `package`; the UI warns before calling this if edited_package exists (this
// route does not clear edits — saveEdits/revert own that), but a fresh
// `package` + `coverage` is written. maxDuration for the ~15s model call.
export const maxDuration = 30;

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const row = await getCall(id);
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const today = row.call_date ?? new Date().toISOString().slice(0, 10);
  try {
    const { pkg, coverage } = await processNotes(row.raw_notes, today);
    await setProcessed(id, pkg, coverage);
    return NextResponse.json({ id, pkg, coverage });
  } catch (err) {
    const message =
      err instanceof ProcessError ? err.message : "Unexpected error.";
    await setError(id, message);
    const status =
      err instanceof ProcessError && err.kind === "refusal" ? 422 : 502;
    return NextResponse.json({ id, error: message }, { status });
  }
}
