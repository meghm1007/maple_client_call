import { NextResponse } from "next/server";
import { getCall, saveEdits, revertEdits } from "@/lib/calls";
import { computeCoverage } from "@/lib/coverage";
import type { FollowUpPackage } from "@/lib/schema";

// Persist Nelson's edited package (or revert to the original). Coverage is
// recomputed server-side against the immutable raw_notes so the stored report
// always matches what's saved — the client recomputes the same thing live for
// instant feedback, but the server is the source of truth.

// POST { edited: FollowUpPackage } -> save edits
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const row = await getCall(id);
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });

  let edited: FollowUpPackage;
  try {
    const body = await req.json();
    edited = body.edited as FollowUpPackage;
    if (!edited || typeof edited !== "object") throw new Error();
  } catch {
    return NextResponse.json({ error: "Invalid edited package." }, { status: 400 });
  }

  const coverage = computeCoverage(row.raw_notes, edited);
  const updated = await saveEdits(id, edited, coverage);
  return NextResponse.json({ id, coverage, edited: updated.edited_package });
}

// DELETE -> revert to the original model package
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const row = await getCall(id);
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!row.package) {
    return NextResponse.json({ error: "No original package to revert to." }, { status: 400 });
  }

  const coverage = computeCoverage(row.raw_notes, row.package);
  await revertEdits(id, coverage);
  return NextResponse.json({ id, pkg: row.package, coverage });
}
