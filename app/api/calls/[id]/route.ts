import { NextResponse } from "next/server";
import { getCall, effectivePackage } from "@/lib/calls";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const row = await getCall(id);
    if (!row) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    // Return the full row plus the effective package so the client can render
    // and (in Piece 3) re-verify coverage against raw_notes.
    return NextResponse.json({ call: row, effective: effectivePackage(row) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
